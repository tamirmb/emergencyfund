import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

/**
 * Create a Drizzle client backed by a pg connection pool.
 * @param connectionString Postgres connection URL.
 * @return The Drizzle database and the underlying pool (call `pool.end()` on shutdown).
 */
export function createDb(connectionString: string) {
  const pool = new pg.Pool({ connectionString });
  const db = drizzle({ client: pool, schema, casing: "snake_case" });
  return { db, pool };
}

export type Database = ReturnType<typeof createDb>["db"];
