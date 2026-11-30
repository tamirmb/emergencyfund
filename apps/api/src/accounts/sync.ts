/** Pulls accounts and balances from a provider into the database. Safe to run repeatedly. */
import { type Database, schema } from "@emergencyfund/db";
import { type LinkProvider, ProviderError } from "@emergencyfund/providers";
import { and, eq, sql } from "drizzle-orm";
import type { SecretCipher } from "../crypto.js";

export interface SyncDeps {
  db: Database;
  plaid?: LinkProvider;
  cipher: SecretCipher;
  /** IANA time zone that decides which calendar day a snapshot belongs to. Defaults to UTC. */
  timeZone?: string;
}

export type SyncResult = { status: "active" } | { status: "needs_reauth" | "error"; errorCode: string | null };

/**
 * Calendar date (YYYY-MM-DD) of an instant in a time zone. One snapshot per account per such date.
 * @param timeZone IANA zone, for example "America/Los_Angeles". Defaults to UTC.
 */
export function snapshotDate(now: Date, timeZone = "UTC"): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Sync one connection: upsert its accounts and today's balance snapshot, and record connection health.
 * New accounts are owned 100% by the member who created the connection.
 * @param connectionId Connection to sync. Callers must already have checked it belongs to the viewer's household.
 */
export async function syncConnection(deps: SyncDeps, connectionId: string, now = new Date()): Promise<SyncResult> {
  const { db, cipher } = deps;
  const [conn] = await db.select().from(schema.connection).where(eq(schema.connection.id, connectionId));
  if (!conn) throw new Error(`connection ${connectionId} not found`);
  if (conn.provider !== "plaid" || !deps.plaid || !conn.accessTokenEnc) {
    return { status: "error", errorCode: "provider_unavailable" };
  }

  let fetched: Awaited<ReturnType<LinkProvider["fetchAccounts"]>>;
  try {
    fetched = await deps.plaid.fetchAccounts(cipher.decrypt(conn.accessTokenEnc));
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    const status = error.code === "reauth_required" ? "needs_reauth" : "error";
    await db
      .update(schema.connection)
      .set({ status, errorCode: error.providerCode ?? error.code })
      .where(eq(schema.connection.id, connectionId));
    return { status, errorCode: error.providerCode ?? error.code };
  }

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ providerAccountId: schema.financialAccount.providerAccountId })
      .from(schema.financialAccount)
      .where(eq(schema.financialAccount.connectionId, connectionId));
    const existingIds = new Set(existing.map((row) => row.providerAccountId));

    if (fetched.accounts.length > 0) {
      const upserted = await tx
        .insert(schema.financialAccount)
        .values(
          fetched.accounts.map((account) => ({
            householdId: conn.householdId,
            connectionId,
            providerAccountId: account.providerAccountId,
            name: account.name,
            officialName: account.officialName,
            mask: account.mask,
            type: account.type,
            subtype: account.subtype,
            classification: account.classification,
            currency: account.currency,
          })),
        )
        .onConflictDoUpdate({
          target: [schema.financialAccount.connectionId, schema.financialAccount.providerAccountId],
          // User-controlled fields (visibility, hidden, include in net worth) are never overwritten by a sync.
          set: {
            name: sql`excluded.name`,
            officialName: sql`excluded.official_name`,
            mask: sql`excluded.mask`,
            type: sql`excluded.type`,
            subtype: sql`excluded.subtype`,
            classification: sql`excluded.classification`,
            currency: sql`excluded.currency`,
          },
        })
        .returning({ id: schema.financialAccount.id, providerAccountId: schema.financialAccount.providerAccountId });

      const idByProviderId = new Map(upserted.map((row) => [row.providerAccountId, row.id]));
      const newOwners = upserted
        .filter((row) => !existingIds.has(row.providerAccountId))
        .map((row) => ({ accountId: row.id, memberId: conn.createdByMemberId, shareBps: 10_000 }))
        .filter((row): row is { accountId: string; memberId: string; shareBps: number } => row.memberId !== null);
      if (newOwners.length > 0) await tx.insert(schema.accountOwner).values(newOwners).onConflictDoNothing();

      const snapshots = fetched.accounts.flatMap((account) => {
        const accountId = idByProviderId.get(account.providerAccountId);
        if (!accountId || account.balanceMinor === null) return [];
        return [
          {
            accountId,
            asOf: snapshotDate(now, deps.timeZone),
            balanceMinor: account.balanceMinor,
            availableMinor: account.availableMinor,
            limitMinor: account.limitMinor,
            source: "sync" as const,
          },
        ];
      });
      if (snapshots.length > 0) {
        await tx
          .insert(schema.balanceSnapshot)
          .values(snapshots)
          .onConflictDoUpdate({
            target: [schema.balanceSnapshot.accountId, schema.balanceSnapshot.asOf],
            set: {
              balanceMinor: sql`excluded.balance_minor`,
              availableMinor: sql`excluded.available_minor`,
              limitMinor: sql`excluded.limit_minor`,
              source: sql`excluded.source`,
              updatedAt: sql`now()`,
            },
          });
      }
    }

    await tx
      .update(schema.connection)
      .set({
        status: "active",
        errorCode: null,
        lastSyncedAt: now,
        institutionId: fetched.institutionId ?? conn.institutionId,
        institutionName: fetched.institutionName ?? conn.institutionName,
      })
      .where(and(eq(schema.connection.id, connectionId), eq(schema.connection.householdId, conn.householdId)));
  });

  return { status: "active" };
}
