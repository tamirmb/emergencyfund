import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";

const valid = {
  DATABASE_URL: "postgres://localhost/test",
  BETTER_AUTH_SECRET: "x".repeat(32),
  APP_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
};

describe("loadEnv", () => {
  it("accepts an https or localhost Plaid redirect URI", () => {
    expect(loadEnv({ ...valid, PLAID_REDIRECT_URI: "https://money.example.ts.net/oauth" }).PLAID_REDIRECT_URI).toBe(
      "https://money.example.ts.net/oauth",
    );
    expect(loadEnv({ ...valid, PLAID_REDIRECT_URI: "http://localhost:5173/oauth" }).PLAID_REDIRECT_URI).toBe(
      "http://localhost:5173/oauth",
    );
  });

  it("rejects a plain-http redirect URI on another host", () => {
    expect(() => loadEnv({ ...valid, PLAID_REDIRECT_URI: "http://money.example.com/oauth" })).toThrow(/must use https/);
  });

  it("rejects an encryption key that is not 32 bytes", () => {
    expect(() => loadEnv({ ...valid, APP_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") })).toThrow(/32 bytes/);
  });
});
