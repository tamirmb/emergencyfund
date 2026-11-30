import { randomUUID } from "node:crypto";
import { createDb, runMigrations } from "@emergencyfund/db";
import pg from "pg";

/** Admin connection used to create and drop test databases. Defaults to the docker compose `db` service. */
const adminUrl =
  process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://emergencyfund:emergencyfund@localhost:5432/postgres";

/**
 * Create a uniquely named, migrated database so test files can run in parallel.
 * @return The database plus a `drop` function to call in afterAll.
 */
export async function createTestDatabase() {
  const name = `ef_test_${randomUUID().replaceAll("-", "")}`;
  await adminQuery(`create database "${name}"`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const { db, pool } = createDb(url.toString());
  await runMigrations(db);
  return {
    db,
    /** Connection URL of the test database, for tools that open their own pool (pg-boss). */
    url: url.toString(),
    async drop() {
      await pool.end();
      await adminQuery(`drop database if exists "${name}" with (force)`);
    },
  };
}

async function adminQuery(sql: string) {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
