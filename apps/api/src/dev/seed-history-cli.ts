/**
 * Seeds past daily balances for development (source = "backfill"), never overwriting real snapshots.
 *   pnpm --filter @emergencyfund/api seed:history [--days 180] [--email you@example.com] [--clear]
 * --clear removes previously seeded rows first. Refuses to run with PLAID_ENV=production unless --force.
 */
import { parseArgs } from "node:util";
import { createDb, schema } from "@emergencyfund/db";
import { and, eq, inArray } from "drizzle-orm";
import { generateBalanceSeries } from "./history-seed.js";

const { values } = parseArgs({
  options: {
    days: { type: "string", default: "180" },
    email: { type: "string" },
    clear: { type: "boolean", default: false },
    force: { type: "boolean", default: false },
  },
});
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1 || days > 1_830) throw new Error("--days must be between 1 and 1830");
if (process.env.PLAID_ENV === "production" && !values.force) {
  throw new Error("PLAID_ENV=production: refusing to seed fake history into real data (use --force to override)");
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const { db, pool } = createDb(url);
try {
  let householdIds: string[] | undefined;
  if (values.email) {
    const rows = await db
      .select({ householdId: schema.householdMember.householdId })
      .from(schema.householdMember)
      .innerJoin(schema.user, eq(schema.user.id, schema.householdMember.userId))
      .where(eq(schema.user.email, values.email));
    householdIds = rows.map((row) => row.householdId);
    if (householdIds.length === 0) throw new Error(`no households for ${values.email}`);
  }

  const accounts = await db
    .select({ id: schema.financialAccount.id, name: schema.financialAccount.name, type: schema.financialAccount.type })
    .from(schema.financialAccount)
    .where(householdIds ? inArray(schema.financialAccount.householdId, householdIds) : undefined);
  const accountIds = accounts.map((account) => account.id);
  if (accountIds.length === 0) throw new Error("no accounts to seed; connect a sandbox bank first");

  if (values.clear) {
    await db
      .delete(schema.balanceSnapshot)
      .where(and(inArray(schema.balanceSnapshot.accountId, accountIds), eq(schema.balanceSnapshot.source, "backfill")));
  }

  let inserted = 0;
  for (const account of accounts) {
    // Anchor on the oldest real snapshot so seeded days lead into real data without overlapping it.
    const [anchor] = await db
      .select({ asOf: schema.balanceSnapshot.asOf, balanceMinor: schema.balanceSnapshot.balanceMinor })
      .from(schema.balanceSnapshot)
      .where(and(eq(schema.balanceSnapshot.accountId, account.id), eq(schema.balanceSnapshot.source, "sync")))
      .orderBy(schema.balanceSnapshot.asOf)
      .limit(1);
    if (!anchor) {
      console.log(`  skip ${account.name}: no synced balance yet`);
      continue;
    }
    const rows = generateBalanceSeries({
      accountId: account.id,
      type: account.type,
      anchorMinor: anchor.balanceMinor,
      anchorDate: anchor.asOf,
      days,
    }).map((entry) => ({ accountId: account.id, ...entry, source: "backfill" as const }));
    const result = await db.insert(schema.balanceSnapshot).values(rows).onConflictDoNothing().returning({
      asOf: schema.balanceSnapshot.asOf,
    });
    inserted += result.length;
    console.log(`  ${account.name}: ${result.length} days`);
  }
  console.log(`seeded ${inserted} snapshots across ${accounts.length} accounts`);
} finally {
  await pool.end();
}
