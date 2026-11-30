import type { Database } from "@emergencyfund/db";
import { Hono } from "hono";
import type { Auth } from "./auth.js";
import { meRoutes } from "./routes/me.js";

/**
 * Build the HTTP app. Kept free of process-level concerns so tests can call `app.request()`.
 */
export function createApp({ auth, db }: { auth: Auth; db: Database }) {
  return new Hono()
    .get("/api/health", (c) => c.json({ status: "ok" }))
    .on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw))
    .route("/api/me", meRoutes(auth, db));
}
