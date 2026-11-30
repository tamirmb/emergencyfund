import { createDb, runMigrations } from "@emergencyfund/db";
import { createPlaidProvider } from "@emergencyfund/providers";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { PgBoss } from "pg-boss";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { createSecretCipher } from "./crypto.js";
import { loadEnv, parseOrigins } from "./env.js";
import { startJobs } from "./jobs/register.js";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
await runMigrations(db);

const auth = createAuth({
  db,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: parseOrigins(env.TRUSTED_ORIGINS),
});
const plaid =
  env.PLAID_CLIENT_ID && env.PLAID_SECRET
    ? createPlaidProvider({
        clientId: env.PLAID_CLIENT_ID,
        secret: env.PLAID_SECRET,
        env: env.PLAID_ENV,
        redirectUri: env.PLAID_REDIRECT_URI,
      })
    : undefined;
if (!plaid) console.warn("PLAID_CLIENT_ID / PLAID_SECRET not set: bank connections are disabled");

const cipher = createSecretCipher(env.APP_ENCRYPTION_KEY);
const timeZone = env.SYNC_TIMEZONE;
const app = createApp({ auth, db, cipher, plaid, timeZone });

// Background jobs share the app database; pg-boss keeps its tables in its own `pgboss` schema.
const boss = env.JOBS_ENABLED ? new PgBoss(env.DATABASE_URL) : undefined;
if (boss) {
  boss.on("error", (error) => console.error("job queue error:", error));
  await boss.start();
  await startJobs(boss, { db, cipher, plaid, timeZone }, { cron: env.SYNC_CRON, timeZone });
  console.log(`daily sync scheduled: "${env.SYNC_CRON}" (${timeZone})`);
}

if (env.WEB_DIST_DIR) {
  const root = env.WEB_DIST_DIR;
  app.use("/*", serveStatic({ root }));
  // SPA fallback: any non-API route renders the web app.
  app.get("*", serveStatic({ root, path: "index.html" }));
}

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`api listening on http://localhost:${info.port}`);
});

const shutdown = async () => {
  server.close();
  await boss?.stop();
  await pool.end();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
