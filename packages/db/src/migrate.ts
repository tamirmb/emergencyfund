import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Database } from "./client.js";

const defaultMigrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * Apply all pending migrations.
 * @param db Database to migrate.
 * @param migrationsFolder Folder with drizzle-kit output. Defaults to MIGRATIONS_DIR or this package's drizzle/ folder.
 */
export async function runMigrations(db: Database, migrationsFolder?: string): Promise<void> {
  await migrate(db, {
    migrationsFolder: migrationsFolder ?? process.env.MIGRATIONS_DIR ?? defaultMigrationsFolder,
  });
}
