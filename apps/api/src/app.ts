import type { Database } from "@emergencyfund/db";
import type { LinkProvider } from "@emergencyfund/providers";
import { Hono } from "hono";
import type { Auth } from "./auth.js";
import type { SecretCipher } from "./crypto.js";
import { connectionRoutes } from "./routes/connections.js";
import { historyRoutes } from "./routes/history.js";
import { meRoutes } from "./routes/me.js";
import { netWorthRoutes } from "./routes/net-worth.js";

export interface AppDeps {
  auth: Auth;
  db: Database;
  cipher: SecretCipher;
  /** Absent when Plaid credentials are not configured. */
  plaid?: LinkProvider;
  /** Time zone for snapshot dates (SYNC_TIMEZONE). */
  timeZone?: string;
}

/**
 * Build the HTTP app. Kept free of process-level concerns so tests can call `app.request()`.
 */
export function createApp({ auth, db, cipher, plaid, timeZone }: AppDeps) {
  return new Hono()
    .get("/api/health", (c) => c.json({ status: "ok" }))
    .on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw))
    .route("/api/me", meRoutes(auth, db))
    .route("/api/net-worth/history", historyRoutes(auth, db, timeZone))
    .route("/api/net-worth", netWorthRoutes(auth, db))
    .route("/api/connections", connectionRoutes(auth, { db, cipher, plaid, timeZone }));
}
