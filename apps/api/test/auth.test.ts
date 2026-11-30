import { type Database, schema } from "@emergencyfund/db";
import { meResponseSchema } from "@emergencyfund/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { createSecretCipher } from "../src/crypto.js";
import { createHousehold } from "../src/households.js";
import { createTestDatabase } from "./test-db.js";

const baseURL = "http://localhost:3000";
let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Database;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  const auth = createAuth({ db, secret: "test-secret-that-is-at-least-32-characters", baseURL, trustedOrigins: [] });
  app = createApp({ auth, db, cipher: createSecretCipher(Buffer.alloc(32, 1).toString("base64")) });
});

afterAll(async () => {
  await testDb?.drop();
});

/** Sign up a fresh user and return their session cookie. */
async function signUp(name: string) {
  const email = `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const response = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseURL },
    body: JSON.stringify({ name, email, password: "correct-horse-battery" }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie");
  expect(cookie).toBeTruthy();
  const sessionCookie = (cookie as string).split(";")[0] as string;
  return { email, cookie: sessionCookie };
}

async function getMe(cookie?: string) {
  return app.request("/api/me", { headers: cookie ? { cookie } : {} });
}

describe("auth and households", () => {
  it("reports health", async () => {
    const response = await app.request("/api/health");
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("rejects /api/me without a session", async () => {
    expect((await getMe()).status).toBe(401);
  });

  it("creates an owned household on sign-up and makes it active", async () => {
    const { email, cookie } = await signUp("Alex");
    const response = await getMe(cookie);
    expect(response.status).toBe(200);
    const me = meResponseSchema.parse(await response.json());
    expect(me.user.email).toBe(email);
    expect(me.households).toHaveLength(1);
    expect(me.households[0]).toMatchObject({ householdName: "Alex's household", role: "owner", displayName: "Alex" });
    expect(me.activeHouseholdId).toBe(me.households[0]?.householdId);
  });

  it("lists every household a user belongs to", async () => {
    const { cookie } = await signUp("Sam");
    const before = meResponseSchema.parse(await (await getMe(cookie)).json());
    await createHousehold(db, { id: before.user.id, name: "Sam" }, "Parents");
    const after = meResponseSchema.parse(await (await getMe(cookie)).json());
    expect(after.households.map((membership) => membership.householdName)).toEqual(["Sam's household", "Parents"]);
    expect(after.activeHouseholdId).toBe(before.activeHouseholdId);
  });

  it("returns 403 once the user is no longer a member of the active household", async () => {
    const { cookie } = await signUp("Jordan");
    const me = meResponseSchema.parse(await (await getMe(cookie)).json());
    await db.delete(schema.householdMember).where(eq(schema.householdMember.userId, me.user.id));
    expect((await getMe(cookie)).status).toBe(403);
  });
});
