import { type Database, schema } from "@emergencyfund/db";
import { computeNetWorth, type NetWorthResponse, type Totals } from "@emergencyfund/shared";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { loadViewableAccounts } from "../accounts/visibility.js";
import type { Auth } from "../auth.js";
import { type HouseholdContext, requireHousehold } from "../middleware/household.js";

const serializeTotals = (totals: Totals | undefined) => ({
  assetsMinor: String(totals?.assetsMinor ?? 0n),
  liabilitiesMinor: String(totals?.liabilitiesMinor ?? 0n),
  netWorthMinor: String(totals?.netWorthMinor ?? 0n),
});

/** GET /api/net-worth: current net worth for the household and each member, as the viewer may see it. */
export function netWorthRoutes(auth: Auth, db: Database) {
  return new Hono<HouseholdContext>().use(requireHousehold(auth, db)).get("/", async (c) => {
    const viewer = { householdId: c.var.householdId, memberId: c.var.memberId };
    const [[household], members, connections, viewable] = await Promise.all([
      db.select().from(schema.household).where(eq(schema.household.id, viewer.householdId)),
      db
        .select()
        .from(schema.householdMember)
        .where(eq(schema.householdMember.householdId, viewer.householdId))
        .orderBy(asc(schema.householdMember.createdAt)),
      db
        .select()
        .from(schema.connection)
        .where(eq(schema.connection.householdId, viewer.householdId))
        .orderBy(asc(schema.connection.createdAt)),
      loadViewableAccounts(db, viewer),
    ]);
    const currency = household?.baseCurrency ?? "USD";

    const counted = viewable.accounts.filter((account) => account.currency === currency);
    const result = computeNetWorth(
      counted.map((account) => ({ ...account, balanceMinor: account.balanceMinor ?? 0n })),
      members.map((member) => member.id),
    );

    const summarizedByOwner = new Map<string, { count: number; netWorthMinor: bigint }>();
    for (const account of counted) {
      if (account.showDetail || !account.includeInNetWorth) continue;
      const signed = (account.balanceMinor ?? 0n) * (account.classification === "asset" ? 1n : -1n);
      for (const owner of account.owners) {
        const entry = summarizedByOwner.get(owner.memberId) ?? { count: 0, netWorthMinor: 0n };
        entry.count += 1;
        entry.netWorthMinor += (signed * BigInt(owner.shareBps)) / 10_000n;
        summarizedByOwner.set(owner.memberId, entry);
      }
    }

    const body: NetWorthResponse = {
      currency,
      household: serializeTotals(result.household),
      members: members.map((member) => ({
        memberId: member.id,
        displayName: member.displayName,
        color: member.color,
        isViewer: member.id === viewer.memberId,
        totals: serializeTotals(result.byMember[member.id]),
      })),
      accounts: viewable.accounts
        .filter((account) => account.showDetail && !account.isHidden)
        .map((account) => ({
          id: account.id,
          connectionId: account.connectionId,
          institutionName: account.institutionName,
          name: account.name,
          mask: account.mask,
          type: account.type,
          subtype: account.subtype,
          classification: account.classification,
          currency: account.currency,
          balanceMinor: account.balanceMinor === null ? null : String(account.balanceMinor),
          asOf: account.asOf,
          owners: account.owners,
          visibility: account.visibility,
          isOwner: account.isOwner,
        })),
      summarized: [...summarizedByOwner].map(([memberId, entry]) => ({
        memberId,
        count: entry.count,
        netWorthMinor: String(entry.netWorthMinor),
      })),
      excludedPrivateCount: viewable.excludedPrivateCount,
      excludedOtherCurrencyCount: viewable.accounts.length - counted.length,
      connections: connections.map((conn) => ({
        id: conn.id,
        institutionName: conn.institutionName,
        status: conn.status,
        lastSyncedAt: conn.lastSyncedAt?.toISOString() ?? null,
      })),
    };
    return c.json(body);
  });
}
