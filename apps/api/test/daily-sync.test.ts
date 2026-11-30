import { type Database, schema } from "@emergencyfund/db";
import { ProviderError } from "@emergencyfund/providers";
import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type SyncDeps, snapshotDate } from "../src/accounts/sync.js";
import { DAILY_SYNC_QUEUE, findConnectionsDue, handleSyncConnectionJob } from "../src/jobs/daily-sync.js";
import { startJobs } from "../src/jobs/register.js";
import { alexBank, buildTestApp, createFakePlaid } from "./helpers.js";
import { createTestDatabase } from "./test-db.js";

let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Database;
let fake: ReturnType<typeof createFakePlaid>;
let api: ReturnType<typeof buildTestApp>;
let deps: SyncDeps;

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
});
afterAll(async () => {
  await testDb?.drop();
});
beforeEach(async () => {
  // Each test starts with no connections so "due" lists are exact.
  await db.delete(schema.connection);
  fake = createFakePlaid();
  fake.items.set("access-alex", alexBank);
  api = buildTestApp(db, fake.provider);
  deps = { db, cipher: api.cipher, plaid: fake.provider, timeZone: "America/Los_Angeles" };
});

const yesterday = () => new Date(Date.now() - 36 * 60 * 60 * 1000);

/** Sign up and connect the fake bank; the first sync runs during exchange. */
async function connectedUser(name = "Alex") {
  const { cookie } = await api.signUp(name);
  const response = await api.call(cookie, "/api/connections/plaid/exchange", {
    method: "POST",
    body: { publicToken: "public-alex" },
  });
  const { connectionId } = (await response.json()) as { connectionId: string };
  return { cookie, connectionId };
}

async function setConnection(connectionId: string, values: Partial<typeof schema.connection.$inferInsert>) {
  await db.update(schema.connection).set(values).where(eq(schema.connection.id, connectionId));
}

describe("snapshotDate", () => {
  it("uses the calendar day in the configured time zone", () => {
    const instant = new Date("2026-01-01T03:00:00Z");
    expect(snapshotDate(instant)).toBe("2026-01-01");
    expect(snapshotDate(instant, "America/Los_Angeles")).toBe("2025-12-31");
    expect(snapshotDate(instant, "Asia/Tokyo")).toBe("2026-01-01");
  });
});

describe("findConnectionsDue", () => {
  it("skips connections already synced today", async () => {
    await connectedUser();
    expect(await findConnectionsDue(deps, new Date())).toEqual([]);
  });

  it("includes connections last synced on an earlier day, or never", async () => {
    const first = await connectedUser("Alex");
    const second = await connectedUser("Sam");
    await setConnection(first.connectionId, { lastSyncedAt: yesterday() });
    await setConnection(second.connectionId, { lastSyncedAt: null });
    expect((await findConnectionsDue(deps, new Date())).sort()).toEqual(
      [first.connectionId, second.connectionId].sort(),
    );
  });

  it("skips connections that need re-auth or are disconnected", async () => {
    const first = await connectedUser("Alex");
    const second = await connectedUser("Sam");
    await setConnection(first.connectionId, { lastSyncedAt: yesterday(), status: "needs_reauth" });
    await setConnection(second.connectionId, { lastSyncedAt: yesterday(), status: "disconnected" });
    expect(await findConnectionsDue(deps, new Date())).toEqual([]);
  });
});

describe("handleSyncConnectionJob", () => {
  it("syncs and records today's snapshot date in the configured zone", async () => {
    const { connectionId } = await connectedUser();
    await db.delete(schema.balanceSnapshot);
    const result = await handleSyncConnectionJob(deps, { connectionId, date: "unused" });
    expect(result).toEqual({ status: "active" });
    const snapshots = await db.select({ asOf: schema.balanceSnapshot.asOf }).from(schema.balanceSnapshot);
    expect(new Set(snapshots.map((row) => row.asOf))).toEqual(
      new Set([snapshotDate(new Date(), "America/Los_Angeles")]),
    );
  });

  it("throws on provider errors so the queue retries", async () => {
    const { connectionId } = await connectedUser();
    fake.items.set("access-alex", new ProviderError("rate_limited", "RATE_LIMIT_EXCEEDED", "slow down"));
    await expect(handleSyncConnectionJob(deps, { connectionId, date: "x" })).rejects.toThrow(/RATE_LIMIT_EXCEEDED/);
  });

  it("does not retry when the bank needs re-auth", async () => {
    const { connectionId } = await connectedUser();
    fake.items.set("access-alex", new ProviderError("reauth_required", "ITEM_LOGIN_REQUIRED", "login"));
    expect(await handleSyncConnectionJob(deps, { connectionId, date: "x" })).toEqual({
      status: "needs_reauth",
      errorCode: "ITEM_LOGIN_REQUIRED",
    });
  });

  it("skips a connection deleted after the job was queued", async () => {
    expect(await handleSyncConnectionJob(deps, { connectionId: crypto.randomUUID(), date: "x" })).toEqual({
      status: "skipped",
    });
  });
});

describe("pg-boss wiring", () => {
  it("runs a daily-sync job end to end and syncs due connections", async () => {
    const { connectionId } = await connectedUser();
    const stale = yesterday();
    await setConnection(connectionId, { lastSyncedAt: stale });

    const boss = new PgBoss({ connectionString: testDb.url });
    await boss.start();
    try {
      await startJobs(boss, deps, { cron: "0 6 * * *", timeZone: "America/Los_Angeles", pollingIntervalSeconds: 0.5 });
      await boss.send(DAILY_SYNC_QUEUE, {});

      const deadline = Date.now() + 15_000;
      let lastSyncedAt: Date | null = stale;
      while (Date.now() < deadline) {
        const [conn] = await db.select().from(schema.connection).where(eq(schema.connection.id, connectionId));
        lastSyncedAt = conn?.lastSyncedAt ?? null;
        if (lastSyncedAt && lastSyncedAt > stale) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(lastSyncedAt?.getTime()).toBeGreaterThan(stale.getTime());
    } finally {
      await boss.stop({ graceful: false });
    }
  });
});
