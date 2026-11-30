import type { Database } from "@emergencyfund/db";
import type { LinkProvider } from "@emergencyfund/providers";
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
