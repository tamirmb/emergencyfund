import { type Database, schema } from "@emergencyfund/db";
import { type FetchAccountsResult, type LinkProvider, ProviderError } from "@emergencyfund/providers";
import { meResponseSchema, netWorthResponseSchema } from "@emergencyfund/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { syncConnection } from "../src/accounts/sync.js";
import { buildTestApp } from "./helpers.js";
import { createTestDatabase } from "./test-db.js";

/** In-memory Plaid stand-in. Public token "public-<name>" exchanges to access token "access-<name>". */
function createFakePlaid() {
  const items = new Map<string, FetchAccountsResult | ProviderError>();
  const removed: string[] = [];
  let removeError: ProviderError | null = null;
  const provider: LinkProvider = {
    id: "plaid",
    async createLinkToken({ accessToken }) {
      return accessToken ? `link-update-${accessToken}` : "link-new";
    },
    async exchangePublicToken(publicToken) {
      const name = publicToken.replace("public-", "");
      return { itemId: `item-${name}-${crypto.randomUUID()}`, accessToken: `access-${name}` };
    },
    async fetchAccounts(accessToken) {
      const result = items.get(accessToken);
      if (!result) throw new ProviderError("unknown", "ITEM_NOT_FOUND", "no such item");
      if (result instanceof ProviderError) throw result;
      return result;
    },
    async removeItem(accessToken) {
      if (removeError) throw removeError;
      removed.push(accessToken);
    },
  };
  return {
    provider,
    items,
    removed,
    failRemovalWith(error: ProviderError | null) {
      removeError = error;
    },
  };
}

const usd = { currency: "USD", officialName: null, availableMinor: null, limitMinor: null } as const;
const alexBank: FetchAccountsResult = {
  institutionId: "ins_1",
  institutionName: "First Platypus Bank",
  accounts: [
    {
      ...usd,
      providerAccountId: "chk",
      name: "Checking",
      mask: "1111",
      type: "cash",
      subtype: "checking",
      classification: "asset",
      balanceMinor: 100_000n,
    },
    {
      ...usd,
      providerAccountId: "cc",
      name: "Card",
      mask: "2222",
      type: "credit",
      subtype: "credit card",
      classification: "liability",
      balanceMinor: 25_000n,
    },
    {
      ...usd,
      providerAccountId: "401k",
      name: "401k",
      mask: "3333",
      type: "retirement",
      subtype: "401k",
      classification: "asset",
      balanceMinor: 500_000n,
    },
  ],
};

let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Database;
let fake: ReturnType<typeof createFakePlaid>;
let api: ReturnType<typeof buildTestApp>;

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
});
afterAll(async () => {
  await testDb?.drop();
});
beforeEach(() => {
  fake = createFakePlaid();
  fake.items.set("access-alex", alexBank);
  api = buildTestApp(db, fake.provider);
});

async function me(cookie: string) {
  return meResponseSchema.parse(await (await api.call(cookie, "/api/me")).json());
}
async function netWorth(cookie: string) {
  const response = await api.call(cookie, "/api/net-worth");
  expect(response.status).toBe(200);
  return netWorthResponseSchema.parse(await response.json());
}
async function connectAlexBank(cookie: string) {
  const response = await api.call(cookie, "/api/connections/plaid/exchange", {
    method: "POST",
    body: { publicToken: "public-alex" },
  });
  expect(response.status).toBe(200);
  return (await response.json()) as { connectionId: string; status: string };
}

/** Sign up Alex with a connected bank, and Sam as a second member of Alex's household. */
async function setupCouple() {
  const alex = await api.signUp("Alex");
  const { connectionId } = await connectAlexBank(alex.cookie);
  const alexMe = await me(alex.cookie);
  const householdId = alexMe.activeHouseholdId;

  const sam = await api.signUp("Sam");
  const samMe = await me(sam.cookie);
  const [samMember] = await db
    .insert(schema.householdMember)
    .values({ householdId, userId: samMe.user.id, role: "member", displayName: "Sam", color: "#f2994a" })
    .returning();
  await db
    .update(schema.session)
    .set({ activeHouseholdId: householdId })
    .where(eq(schema.session.userId, samMe.user.id));

  const alexMemberId = alexMe.households[0]?.memberId as string;
  const accounts = await db
    .select()
    .from(schema.financialAccount)
    .where(eq(schema.financialAccount.connectionId, connectionId));
  const byName = (name: string) => accounts.find((account) => account.name === name)?.id as string;
  return { alex, sam, alexMemberId, samMemberId: samMember?.id as string, connectionId, byName };
}

describe("plaid connection", () => {
  it("returns a link token", async () => {
    const { cookie } = await api.signUp("Alex");
    const response = await api.call(cookie, "/api/connections/plaid/link-token", { method: "POST" });
    expect(await response.json()).toEqual({ linkToken: "link-new" });
  });

  it("reports plaid_not_configured without credentials", async () => {
    const unconfigured = buildTestApp(db);
    const { cookie } = await unconfigured.signUp("Casey");
    const response = await unconfigured.call(cookie, "/api/connections/plaid/link-token", { method: "POST" });
    expect(response.status).toBe(503);
  });

  it("imports accounts, owns them by the connector, and computes net worth", async () => {
    const { cookie } = await api.signUp("Alex");
    const result = await connectAlexBank(cookie);
    expect(result.status).toBe("active");

    const body = await netWorth(cookie);
    expect(body.household).toEqual({ assetsMinor: "600000", liabilitiesMinor: "25000", netWorthMinor: "575000" });
    expect(body.members).toHaveLength(1);
    expect(body.members[0]).toMatchObject({ isViewer: true, totals: { netWorthMinor: "575000" } });
    expect(body.accounts.map((account) => account.name)).toEqual(["Checking", "Card", "401k"]);
    expect(body.accounts.every((account) => account.isOwner && account.owners[0]?.shareBps === 10_000)).toBe(true);
    expect(body.connections[0]).toMatchObject({ institutionName: "First Platypus Bank", status: "active" });
  });

  it("stores the access token encrypted", async () => {
    const { cookie } = await api.signUp("Alex");
    const { connectionId } = await connectAlexBank(cookie);
    const [conn] = await db.select().from(schema.connection).where(eq(schema.connection.id, connectionId));
    expect(conn?.accessTokenEnc).not.toContain("access-alex");
    expect(api.cipher.decrypt(conn?.accessTokenEnc as string)).toBe("access-alex");
  });

  it("is idempotent: re-syncing keeps one snapshot per account per day and updates the balance", async () => {
    const { cookie } = await api.signUp("Alex");
    const { connectionId } = await connectAlexBank(cookie);
    fake.items.set("access-alex", {
      ...alexBank,
      accounts: alexBank.accounts.map((account) =>
        account.providerAccountId === "chk" ? { ...account, balanceMinor: 120_000n } : account,
      ),
    });
    await syncConnection({ db, cipher: api.cipher, plaid: fake.provider }, connectionId);

    const accounts = await db
      .select()
      .from(schema.financialAccount)
      .where(eq(schema.financialAccount.connectionId, connectionId));
    expect(accounts).toHaveLength(3);
    for (const account of accounts) {
      const snapshots = await db
        .select()
        .from(schema.balanceSnapshot)
        .where(eq(schema.balanceSnapshot.accountId, account.id));
      expect(snapshots).toHaveLength(1);
    }
    expect((await netWorth(cookie)).household.netWorthMinor).toBe("595000");
  });

  it("marks the connection needs_reauth when the provider requires login, and offers an update-mode token", async () => {
    const { cookie } = await api.signUp("Alex");
    const { connectionId } = await connectAlexBank(cookie);
    fake.items.set("access-alex", new ProviderError("reauth_required", "ITEM_LOGIN_REQUIRED", "login required"));
    const result = await syncConnection({ db, cipher: api.cipher, plaid: fake.provider }, connectionId);
    expect(result).toEqual({ status: "needs_reauth", errorCode: "ITEM_LOGIN_REQUIRED" });

    const body = await netWorth(cookie);
    expect(body.connections[0]?.status).toBe("needs_reauth");
    expect(body.household.netWorthMinor).toBe("575000");

    const response = await api.call(cookie, `/api/connections/${connectionId}/link-token`, { method: "POST" });
    expect(await response.json()).toEqual({ linkToken: "link-update-access-alex" });
  });

  it("rate-limits manual refresh", async () => {
    const { cookie } = await api.signUp("Alex");
    await connectAlexBank(cookie);
    const response = await api.call(cookie, "/api/connections/sync", { method: "POST" });
    const { results } = (await response.json()) as { results: { status: string }[] };
    expect(results.map((result) => result.status)).toEqual(["skipped"]);
  });
});

describe("visibility between partners", () => {
  it("shows a partner's accounts at the default `balance` visibility", async () => {
    const { sam, alexMemberId, samMemberId } = await setupCouple();
    const body = await netWorth(sam.cookie);
    expect(body.household.netWorthMinor).toBe("575000");
    expect(body.accounts).toHaveLength(3);
    expect(body.accounts.every((account) => !account.isOwner)).toBe(true);
    const totals = Object.fromEntries(body.members.map((member) => [member.memberId, member.totals.netWorthMinor]));
    expect(totals).toEqual({ [alexMemberId]: "575000", [samMemberId]: "0" });
  });

  it("hides and excludes a partner's private accounts, but not from the owner", async () => {
    const { alex, sam, byName } = await setupCouple();
    await db
      .update(schema.financialAccount)
      .set({ visibility: "private" })
      .where(eq(schema.financialAccount.id, byName("Checking")));

    const samView = await netWorth(sam.cookie);
    expect(samView.household.netWorthMinor).toBe("475000");
    expect(samView.accounts.map((account) => account.name)).toEqual(["Card", "401k"]);
    expect(samView.excludedPrivateCount).toBe(1);

    const alexView = await netWorth(alex.cookie);
    expect(alexView.household.netWorthMinor).toBe("575000");
    expect(alexView.excludedPrivateCount).toBe(0);
  });

  it("folds a partner's `summary` accounts into one line but counts them", async () => {
    const { sam, alexMemberId, byName } = await setupCouple();
    await db
      .update(schema.financialAccount)
      .set({ visibility: "summary" })
      .where(eq(schema.financialAccount.id, byName("401k")));

    const body = await netWorth(sam.cookie);
    expect(body.household.netWorthMinor).toBe("575000");
    expect(body.accounts.map((account) => account.name)).toEqual(["Checking", "Card"]);
    expect(body.summarized).toEqual([{ memberId: alexMemberId, count: 1, netWorthMinor: "500000" }]);
  });

  it("splits joint accounts by ownership share", async () => {
    const { alex, alexMemberId, samMemberId, byName } = await setupCouple();
    const checking = byName("Checking");
    await db.update(schema.accountOwner).set({ shareBps: 5_000 }).where(eq(schema.accountOwner.accountId, checking));
    await db.insert(schema.accountOwner).values({ accountId: checking, memberId: samMemberId, shareBps: 5_000 });

    const body = await netWorth(alex.cookie);
    const totals = Object.fromEntries(body.members.map((member) => [member.memberId, member.totals.netWorthMinor]));
    expect(totals).toEqual({ [alexMemberId]: "525000", [samMemberId]: "50000" });
    expect(body.household.netWorthMinor).toBe("575000");
  });
});

describe("household isolation", () => {
  it("never shows another household's accounts or connections", async () => {
    const { connectionId } = await setupCouple();
    const jordan = await api.signUp("Jordan");

    const body = await netWorth(jordan.cookie);
    expect(body.accounts).toEqual([]);
    expect(body.connections).toEqual([]);
    expect(body.household.netWorthMinor).toBe("0");

    const response = await api.call(jordan.cookie, `/api/connections/${connectionId}/link-token`, { method: "POST" });
    expect(response.status).toBe(404);
  });

  it("rejects unauthenticated requests", async () => {
    expect((await api.app.request("/api/net-worth")).status).toBe(401);
    expect((await api.app.request("/api/connections/sync", { method: "POST" })).status).toBe(401);
  });
});

describe("disconnect", () => {
  async function countRows(connectionId: string) {
    const accounts = await db
      .select({ id: schema.financialAccount.id })
      .from(schema.financialAccount)
      .where(eq(schema.financialAccount.connectionId, connectionId));
    const [conn] = await db.select().from(schema.connection).where(eq(schema.connection.id, connectionId));
    return { connection: conn ? 1 : 0, accounts: accounts.length };
  }

  it("revokes the Plaid item and deletes the connection with its accounts and history", async () => {
    const { cookie } = await api.signUp("Alex");
    const { connectionId } = await connectAlexBank(cookie);

    const response = await api.call(cookie, `/api/connections/${connectionId}`, { method: "DELETE" });
    expect(response.status).toBe(200);
    expect(fake.removed).toEqual(["access-alex"]);
    expect(await countRows(connectionId)).toEqual({ connection: 0, accounts: 0 });

    const body = await netWorth(cookie);
    expect(body.accounts).toEqual([]);
    expect(body.household.netWorthMinor).toBe("0");
  });

  it("keeps the connection when Plaid fails, so the user can retry", async () => {
    const { cookie } = await api.signUp("Alex");
    const { connectionId } = await connectAlexBank(cookie);
    fake.failRemovalWith(new ProviderError("unknown", "INTERNAL_SERVER_ERROR", "plaid down"));

    const response = await api.call(cookie, `/api/connections/${connectionId}`, { method: "DELETE" });
    expect(response.status).toBe(502);
    expect(await countRows(connectionId)).toEqual({ connection: 1, accounts: 3 });
  });

  it("returns 404 for another household's connection", async () => {
    const { connectionId } = await setupCouple();
    const jordan = await api.signUp("Jordan");
    const response = await api.call(jordan.cookie, `/api/connections/${connectionId}`, { method: "DELETE" });
    expect(response.status).toBe(404);
    expect(fake.removed).toEqual([]);
  });

  it("only lets the member who connected it, or a household owner, disconnect", async () => {
    const { sam, connectionId } = await setupCouple();
    const response = await api.call(sam.cookie, `/api/connections/${connectionId}`, { method: "DELETE" });
    expect(response.status).toBe(403);
    expect(await countRows(connectionId)).toEqual({ connection: 1, accounts: 3 });
  });
});
