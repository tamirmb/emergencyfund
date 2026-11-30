import { schema } from "@emergencyfund/db";
import { ProviderError } from "@emergencyfund/providers";
import { exchangePublicTokenSchema } from "@emergencyfund/shared";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { type SyncDeps, syncConnection } from "../accounts/sync.js";
import type { Auth } from "../auth.js";
import { type HouseholdContext, requireHousehold } from "../middleware/household.js";

/** Minimum time between manual refreshes of one connection. */
const REFRESH_COOLDOWN_MS = 60_000;

/**
 * Connection management:
 * - POST /plaid/link-token: token to open Plaid Link for a new connection
 * - POST /plaid/exchange: store a new connection from Link's public token and run the first sync
 * - POST /:id/link-token: token for Plaid Link update mode (repair a connection that needs re-auth)
 * - POST /sync: refresh all of the household's connections
 * - DELETE /:id: revoke the connection at the provider, then delete it with its accounts and balance history
 */
export function connectionRoutes(auth: Auth, deps: SyncDeps) {
  const { db, plaid, cipher } = deps;

  const findConnection = async (householdId: string, connectionId: string) => {
    const [conn] = await db
      .select()
      .from(schema.connection)
      .where(and(eq(schema.connection.id, connectionId), eq(schema.connection.householdId, householdId)));
    return conn;
  };

  const app = new Hono<HouseholdContext>().use(requireHousehold(auth, db));

  app.onError((error, c) => {
    if (error instanceof ProviderError) {
      return c.json({ error: "provider_error", code: error.providerCode ?? error.code }, 502);
    }
    throw error;
  });

  return app
    .post("/plaid/link-token", async (c) => {
      if (!plaid) return c.json({ error: "plaid_not_configured" }, 503);
      const linkToken = await plaid.createLinkToken({ clientUserId: c.var.memberId });
      return c.json({ linkToken });
    })
    .post("/plaid/exchange", async (c) => {
      if (!plaid) return c.json({ error: "plaid_not_configured" }, 503);
      const parsed = exchangePublicTokenSchema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: "invalid_request" }, 400);

      const { itemId, accessToken } = await plaid.exchangePublicToken(parsed.data.publicToken);
      const [created] = await db
        .insert(schema.connection)
        .values({
          householdId: c.var.householdId,
          createdByMemberId: c.var.memberId,
          provider: "plaid",
          providerItemId: itemId,
          accessTokenEnc: cipher.encrypt(accessToken),
        })
        .returning({ id: schema.connection.id });
      if (!created) throw new Error("failed to create connection");

      const result = await syncConnection(deps, created.id);
      return c.json({ connectionId: created.id, ...result });
    })
    .post("/:id/link-token", async (c) => {
      if (!plaid) return c.json({ error: "plaid_not_configured" }, 503);
      const conn = await findConnection(c.var.householdId, c.req.param("id"));
      if (!conn?.accessTokenEnc) return c.json({ error: "not_found" }, 404);
      const linkToken = await plaid.createLinkToken({
        clientUserId: c.var.memberId,
        accessToken: cipher.decrypt(conn.accessTokenEnc),
      });
      return c.json({ linkToken });
    })
    .delete("/:id", async (c) => {
      const conn = await findConnection(c.var.householdId, c.req.param("id"));
      if (!conn) return c.json({ error: "not_found" }, 404);

      const [member] = await db
        .select({ role: schema.householdMember.role })
        .from(schema.householdMember)
        .where(eq(schema.householdMember.id, c.var.memberId));
      if (conn.createdByMemberId !== c.var.memberId && member?.role !== "owner") {
        return c.json({ error: "forbidden" }, 403);
      }

      // Revoke first so billing stops. If the provider call fails, keep the row so the user can retry.
      if (conn.provider === "plaid" && conn.accessTokenEnc) {
        if (!plaid) return c.json({ error: "plaid_not_configured" }, 503);
        await plaid.removeItem(cipher.decrypt(conn.accessTokenEnc));
      }
      // Accounts, ownership, and snapshots cascade.
      await db.delete(schema.connection).where(eq(schema.connection.id, conn.id));
      return c.json({ deleted: true });
    })
    .post("/sync", async (c) => {
      const connections = await db
        .select({
          id: schema.connection.id,
          status: schema.connection.status,
          lastSyncedAt: schema.connection.lastSyncedAt,
        })
        .from(schema.connection)
        .where(and(eq(schema.connection.householdId, c.var.householdId), ne(schema.connection.status, "disconnected")));
      const now = Date.now();
      const results = [];
      for (const conn of connections) {
        // Only healthy connections are rate-limited, so a sync right after a re-auth always runs.
        const recentlySynced = conn.lastSyncedAt && now - conn.lastSyncedAt.getTime() < REFRESH_COOLDOWN_MS;
        if (conn.status === "active" && recentlySynced) {
          results.push({ connectionId: conn.id, status: "skipped" as const });
          continue;
        }
        results.push({ connectionId: conn.id, ...(await syncConnection(deps, conn.id)) });
      }
      return c.json({ results });
    });
}
