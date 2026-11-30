import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  TRUSTED_ORIGINS: z.string().default(""),
  PORT: z.coerce.number().int().positive().default(3000),
  /** 32 random bytes, base64. Encrypts provider access tokens. Generate with: openssl rand -base64 32 */
  APP_ENCRYPTION_KEY: z
    .string()
    .refine(
      (value) => Buffer.from(value, "base64").length === 32,
      "APP_ENCRYPTION_KEY must be 32 bytes, base64 encoded",
    ),
  PLAID_CLIENT_ID: z.string().optional(),
  PLAID_SECRET: z.string().optional(),
  PLAID_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  /** OAuth redirect registered in the Plaid Dashboard, for example http://localhost:5173/oauth. HTTPS except on localhost. */
  PLAID_REDIRECT_URI: z
    .string()
    .url()
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" || url.hostname === "localhost";
    }, "PLAID_REDIRECT_URI must use https (http is only allowed for localhost)")
    .optional(),
  /** Run background jobs (daily sync) in this process. */
  JOBS_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  /** When the daily balance sync runs, as a cron expression in SYNC_TIMEZONE. */
  SYNC_CRON: z.string().default("0 6 * * *"),
  /** IANA time zone for the daily sync and for which day a balance snapshot belongs to. */
  SYNC_TIMEZONE: z
    .string()
    .default("UTC")
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "SYNC_TIMEZONE must be an IANA time zone such as America/New_York"),
  /** When set, the API also serves the built web app from this directory. */
  WEB_DIST_DIR: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate process environment.
 * @return Typed configuration. Throws with a readable message if invalid.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment:\n${issues.join("\n")}`);
  }
  return parsed.data;
}

/** Split a comma separated origin list. */
export function parseOrigins(value: string): string[] {
  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}
