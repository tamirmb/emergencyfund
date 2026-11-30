/**
 * Better Auth configuration: email + password login.
 * A user's first household is created when their first session starts. Better Auth runs
 * user.create.after hooks only after the sign-up transaction, so that hook would be too late.
 */
import { type Database, schema } from "@emergencyfund/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { ensureDefaultHousehold } from "./households.js";

export interface AuthOptions {
  db: Database;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
}

/**
 * Build the Better Auth instance.
 * @param options Database and URL configuration.
 */
export function createAuth({ db, secret, baseURL, trustedOrigins }: AuthOptions) {
  return betterAuth({
    secret,
    baseURL,
    trustedOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    session: {
      additionalFields: {
        activeHouseholdId: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (newSession) => ({
            data: { ...newSession, activeHouseholdId: await ensureDefaultHousehold(db, newSession.userId) },
          }),
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
