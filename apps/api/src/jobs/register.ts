/** Wires the daily sync into pg-boss. Kept thin; the logic lives in daily-sync.ts. */
import type { PgBoss } from "pg-boss";
import { type SyncDeps, snapshotDate } from "../accounts/sync.js";
import {
  DAILY_SYNC_QUEUE,
  findConnectionsDue,
  handleSyncConnectionJob,
  SYNC_CONNECTION_QUEUE,
  type SyncConnectionJob,
} from "./daily-sync.js";

export interface JobOptions {
  /** Cron expression for the daily sync, evaluated in `timeZone`. */
  cron: string;
  timeZone: string;
  /** Worker polling interval. Lower in tests. */
  pollingIntervalSeconds?: number;
}

/**
 * Create queues, schedule the daily sync, and start workers.
 * A run missed while the server was off (a closed laptop) is sent once on the next start.
 */
export async function startJobs(boss: PgBoss, deps: SyncDeps, options: JobOptions): Promise<void> {
  const polling = options.pollingIntervalSeconds ? { pollingIntervalSeconds: options.pollingIntervalSeconds } : {};

  await boss.createQueue(DAILY_SYNC_QUEUE);
  await boss.createQueue(SYNC_CONNECTION_QUEUE, { retryLimit: 3, retryDelay: 60, retryBackoff: true });
  await boss.schedule(DAILY_SYNC_QUEUE, options.cron, null, { tz: options.timeZone, missed: "once" });

  await boss.work(DAILY_SYNC_QUEUE, polling, async () => {
    const now = new Date();
    const date = snapshotDate(now, deps.timeZone);
    for (const connectionId of await findConnectionsDue(deps, now)) {
      const job: SyncConnectionJob = { connectionId, date };
      await boss.send(SYNC_CONNECTION_QUEUE, job, { singletonKey: `${connectionId}:${date}` });
    }
  });

  await boss.work<SyncConnectionJob>(SYNC_CONNECTION_QUEUE, polling, async (jobs) => {
    for (const job of jobs) await handleSyncConnectionJob(deps, job.data);
  });
}
