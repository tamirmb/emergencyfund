import type { Database } from "@emergencyfund/db";
import { type FetchAccountsResult, type LinkProvider, ProviderError } from "@emergencyfund/providers";
import { expect } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { createSecretCipher } from "../src/crypto.js";

export const baseURL = "http://localhost:3000";

/** Build an app wired to a test database, with an optional fake Plaid provider. */
export function buildTestApp(db: Database, plaid?: LinkProvider) {
  const auth = createAuth({ db, secret: "test-secret-that-is-at-least-32-characters", baseURL, trustedOrigins: [] });
  const cipher = createSecretCipher(Buffer.alloc(32, 7).toString("base64"));
  const app = createApp({ auth, db, cipher, plaid });

  /** Sign up a fresh user and return their email and session cookie. */
  async function signUp(name: string) {
    const email = `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`;
    const response = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: baseURL },
      body: JSON.stringify({ name, email, password: "correct-horse-battery" }),
    });
    expect(response.status).toBe(200);
    const cookie = (response.headers.get("set-cookie") ?? "").split(";")[0] as string;
    expect(cookie).toBeTruthy();
    return { email, cookie };
  }

  /** Call the API as a signed-in user. */
  async function call(cookie: string, path: string, init: { method?: string; body?: unknown } = {}) {
    return app.request(path, {
      method: init.method ?? "GET",
      headers: { cookie, "content-type": "application/json", origin: baseURL },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  }

  return { app, cipher, signUp, call };
}

/** In-memory Plaid stand-in. Public token "public-<name>" exchanges to access token "access-<name>". */
export function createFakePlaid() {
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
export const alexBank: FetchAccountsResult = {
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
