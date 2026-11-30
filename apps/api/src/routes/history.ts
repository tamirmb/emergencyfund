import { type Database, schema } from "@emergencyfund/db";
import {
  buildHistory,
  dateRange,
  historyRangeSchema,
  type NetWorthHistoryResponse,
  rangeStart,
} from "@emergencyfund/shared";
import { and, asc, desc, eq, gte, inArray, lt, lte } from "drizzle-orm";
import { Hono } from "hono";
import { snapshotDate } from "../accounts/sync.js";
import { loadViewableAccounts } from "../accounts/visibility.js";
import type { Auth } from "../auth.js";
import { type HouseholdContext, requireHousehold } from "../middleware/household.js";

/**
 * GET /api/net-worth/history?range=1M|3M|6M|1Y|ALL (default 3M): daily net worth for the household and each member,
 * from the viewer's visible accounts. The series starts at the earliest snapshot when that is later than the range.
 */
export function historyRoutes(auth: Auth, db: Database, timeZone = "UTC") {
  return new Hono<HouseholdContext>().use(requireHousehold(auth, db)).get("/", async (c) => {
    const parsedRange = historyRangeSchema.safeParse(c.req.query("range") ?? "3M");
    if (!parsedRange.success) return c.json({ error: "invalid_range" }, 400);
    const range = parsedRange.data;

    const viewer = { householdId: c.var.householdId, memberId: c.var.memberId };
    const [[household], members, viewable] = await Promise.all([
      db.select().from(schema.household).where(eq(schema.household.id, viewer.householdId)),
      db
        .select({ id: schema.householdMember.id })
        .from(schema.householdMember)
        .where(eq(schema.householdMember.householdId, viewer.householdId)),
      loadViewableAccounts(db, viewer),
    ]);
    const currency = household?.baseCurrency ?? "USD";
    const accounts = viewable.accounts.filter((account) => account.currency === currency);
    const accountIds = accounts.map((account) => account.id);
    const empty: NetWorthHistoryResponse = { currency, range, points: [] };
    if (accountIds.length === 0) return c.json(empty);

    const today = snapshotDate(new Date(), timeZone);
    const [earliest] = await db
      .select({ asOf: schema.balanceSnapshot.asOf })
      .from(schema.balanceSnapshot)
      .where(inArray(schema.balanceSnapshot.accountId, accountIds))
      .orderBy(asc(schema.balanceSnapshot.asOf))
      .limit(1);
    if (!earliest) return c.json(empty);

    const requested = rangeStart(today, range);
    const start = requested && requested > earliest.asOf ? requested : earliest.asOf;

    const columns = {
      accountId: schema.balanceSnapshot.accountId,
      asOf: schema.balanceSnapshot.asOf,
      balanceMinor: schema.balanceSnapshot.balanceMinor,
    };
    const [inRange, seeds] = await Promise.all([
      db
        .select(columns)
        .from(schema.balanceSnapshot)
        .where(
          and(
            inArray(schema.balanceSnapshot.accountId, accountIds),
            gte(schema.balanceSnapshot.asOf, start),
            lte(schema.balanceSnapshot.asOf, today),
          ),
        ),
      // Latest balance before the range, so the first day carries forward correctly.
      db
        .selectDistinctOn([schema.balanceSnapshot.accountId], columns)
        .from(schema.balanceSnapshot)
        .where(and(inArray(schema.balanceSnapshot.accountId, accountIds), lt(schema.balanceSnapshot.asOf, start)))
        .orderBy(schema.balanceSnapshot.accountId, desc(schema.balanceSnapshot.asOf)),
    ]);

    const points = buildHistory(
      accounts,
      [...seeds, ...inRange],
      dateRange(start, today),
      members.map((member) => member.id),
    );
    const body: NetWorthHistoryResponse = {
      currency,
      range,
      points: points.map((point) => ({
        date: point.date,
        household: {
          assetsMinor: String(point.household.assetsMinor),
          liabilitiesMinor: String(point.household.liabilitiesMinor),
          netWorthMinor: String(point.household.netWorthMinor),
        },
        members: Object.fromEntries(
          Object.entries(point.byMember).map(([memberId, totals]) => [memberId, String(totals.netWorthMinor)]),
        ),
      })),
    };
    return c.json(body);
  });
}
