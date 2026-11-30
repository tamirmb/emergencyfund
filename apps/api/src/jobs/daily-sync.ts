/** Daily balance sync: decides which connections are due and runs one connection's sync as a job. */
import { schema } from "@emergencyfund/db";
import { and, eq, notInArray } from "drizzle-orm";
import { type SyncDeps, type SyncResult, snapshotDate, syncConnection } from "../accounts/sync.js";

export const DAILY_SYNC_QUEUE = "daily-sync";
export const SYNC_CONNECTION_QUEUE = "sync-connection";

export interface SyncConnectionJob {
  connectionId: string;
  /** Calendar date the job is for; part of the dedupe key. */
  date: string;
}

/**
 * Connections that still need today's snapshot. Skips disconnected connections and those needing re-auth
 * (they would fail until the user reconnects), and anything already synced today, so re-running is a no-op.
 * @param now Current instant.
 * @return Connection ids to sync, across all households.
 */
export async function findConnectionsDue(deps: SyncDeps, now: Date): Promise<string[]> {
  const today = snapshotDate(now, deps.timeZone);
  const candidates = await deps.db
    .select({ id: schema.connection.id, lastSyncedAt: schema.connection.lastSyncedAt })
    .from(schema.connection)
    .where(
      and(
        eq(schema.connection.provider, "plaid"),
        notInArray(schema.connection.status, ["disconnected", "needs_reauth"]),
      ),
    );
  return candidates
    .filter((conn) => !conn.lastSyncedAt || snapshotDate(conn.lastSyncedAt, deps.timeZone) !== today)
    .map((conn) => conn.id);
}

/**
 * Run one connection's sync for the job queue.
 * Throws on a provider error so the queue retries with backoff; re-auth and deleted connections do not retry.
 */
export async function handleSyncConnectionJob(
  deps: SyncDeps,
  job: SyncConnectionJob,
): Promise<SyncResult | { status: "skipped" }> {
  const [conn] = await deps.db
    .select({ id: schema.connection.id })
    .from(schema.connection)
    .where(eq(schema.connection.id, job.connectionId));
  if (!conn) return { status: "skipped" };

  const result = await syncConnection(deps, job.connectionId);
  if (result.status === "error") throw new Error(`sync failed for ${job.connectionId}: ${result.errorCode}`);
  return result;
}
