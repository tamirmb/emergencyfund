import { type Database, schema } from "@emergencyfund/db";
import { netWorthHistoryResponseSchema } from "@emergencyfund/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { snapshotDate } from "../src/accounts/sync.js";
import { alexBank, buildTestApp, createFakePlaid } from "./helpers.js";
import { createTestDatabase } from "./test-db.js";

let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Database;
let api: ReturnType<typeof buildTestApp>;

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
});
afterAll(async () => {
  await testDb?.drop();
});
beforeEach(() => {
  const fake = createFakePlaid();
  fake.items.set("access-alex", alexBank);
  api = buildTestApp(db, fake.provider);
});

const today = () => snapshotDate(new Date());
function daysAgo(days: number) {
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/** Alex with the fake bank connected (checking 1000.00, card 250.00 owed, 401k 5000.00 today). */
async function alexWithBank() {
  const { cookie } = await api.signUp("Alex");
  const response = await api.call(cookie, "/api/connections/plaid/exchange", {
    method: "POST",
    body: { publicToken: "public-alex" },
  });
  const { connectionId } = (await response.json()) as { connectionId: string };
  const accounts = await db
    .select()
    .from(schema.financialAccount)
    .where(eq(schema.financialAccount.connectionId, connectionId));
  const byName = (name: string) => accounts.find((account) => account.name === name)?.id as string;
  return { cookie, connectionId, byName };
}

async function history(cookie: string, range?: string) {
  const response = await api.call(cookie, `/api/net-worth/history${range ? `?range=${range}` : ""}`);
  expect(response.status).toBe(200);
  return netWorthHistoryResponseSchema.parse(await response.json());
}

describe("GET /api/net-worth/history", () => {
  it("starts at the earliest snapshot and ends today", async () => {
    const { cookie } = await alexWithBank();
    const body = await history(cookie);
    expect(body.range).toBe("3M");
    expect(body.points).toHaveLength(1);
    expect(body.points[0]).toMatchObject({ date: today(), household: { netWorthMinor: "575000" } });
  });

  it("carries balances forward between snapshots", async () => {
    const { cookie, byName } = await alexWithBank();
    await db.insert(schema.balanceSnapshot).values([
      { accountId: byName("Checking"), asOf: daysAgo(3), balanceMinor: 50_000n, source: "backfill" },
      { accountId: byName("401k"), asOf: daysAgo(3), balanceMinor: 400_000n, source: "backfill" },
      { accountId: byName("Card"), asOf: daysAgo(1), balanceMinor: 10_000n, source: "backfill" },
    ]);

    const body = await history(cookie, "1M");
    expect(body.points.map((point) => point.date)).toEqual([daysAgo(3), daysAgo(2), daysAgo(1), today()]);
    expect(body.points.map((point) => point.household.netWorthMinor)).toEqual(["450000", "450000", "440000", "575000"]);
    const alexMemberId = Object.keys(body.points[0]?.members ?? {})[0] as string;
    expect(body.points[0]?.members[alexMemberId]).toBe("450000");
  });

  it("clips to the requested range and seeds the first day from older data", async () => {
    const { cookie, byName } = await alexWithBank();
    await db.insert(schema.balanceSnapshot).values([
      { accountId: byName("Checking"), asOf: daysAgo(200), balanceMinor: 1n, source: "backfill" },
      { accountId: byName("Checking"), asOf: daysAgo(60), balanceMinor: 70_000n, source: "backfill" },
    ]);

    const oneMonth = await history(cookie, "1M");
    expect(oneMonth.points.length).toBeGreaterThanOrEqual(28);
    expect(oneMonth.points.length).toBeLessThanOrEqual(32);
    // Checking carries 700.00 from 60 days ago; the card and 401k have no data until today.
    expect(oneMonth.points[0]?.household.netWorthMinor).toBe("70000");

    const all = await history(cookie, "ALL");
    expect(all.points[0]?.date).toBe(daysAgo(200));
    expect(all.points).toHaveLength(201);
  });

  it("leaves another member's private accounts out of history", async () => {
    const { cookie, byName } = await alexWithBank();
    const alexMe = (await (await api.call(cookie, "/api/me")).json()) as { activeHouseholdId: string };
    const sam = await api.signUp("Sam");
    const samMe = (await (await api.call(sam.cookie, "/api/me")).json()) as { user: { id: string } };
    await db.insert(schema.householdMember).values({
      householdId: alexMe.activeHouseholdId,
      userId: samMe.user.id,
      role: "member",
      displayName: "Sam",
      color: "#f2994a",
    });
    await db
      .update(schema.session)
      .set({ activeHouseholdId: alexMe.activeHouseholdId })
      .where(eq(schema.session.userId, samMe.user.id));
    await db
      .update(schema.financialAccount)
      .set({ visibility: "private" })
      .where(eq(schema.financialAccount.id, byName("401k")));

    const samView = await history(sam.cookie);
    expect(samView.points.at(-1)?.household.netWorthMinor).toBe("75000");
    const alexView = await history(cookie);
    expect(alexView.points.at(-1)?.household.netWorthMinor).toBe("575000");
  });

  it("returns no points for a household without accounts", async () => {
    const { cookie } = await api.signUp("Jordan");
    expect((await history(cookie, "ALL")).points).toEqual([]);
  });

  it("rejects an unknown range and unauthenticated requests", async () => {
    const { cookie } = await api.signUp("Casey");
    expect((await api.call(cookie, "/api/net-worth/history?range=5Y")).status).toBe(400);
    expect((await api.app.request("/api/net-worth/history")).status).toBe(401);
  });
});
