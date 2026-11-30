import { createDb, runMigrations } from "@emergencyfund/db";
import { createPlaidProvider } from "@emergencyfund/providers";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { createSecretCipher } from "./crypto.js";
import { loadEnv, parseOrigins } from "./env.js";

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

const app = createApp({ auth, db, cipher: createSecretCipher(env.APP_ENCRYPTION_KEY), plaid });

if (env.WEB_DIST_DIR) {
  const root = env.WEB_DIST_DIR;
  app.use("/*", serveStatic({ root }));
  // SPA fallback: any non-API route renders the web app.
  app.get("*", serveStatic({ root, path: "index.html" }));
}

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`api listening on http://localhost:${info.port}`);
});

const shutdown = () => {
  server.close();
  void pool.end();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
