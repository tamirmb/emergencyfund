/** Net-worth history from sparse daily balance snapshots. Pure, no I/O. */
import { computeNetWorth, type NetWorthAccount, type Totals } from "./net-worth.js";

export interface HistoryAccount extends Omit<NetWorthAccount, "balanceMinor"> {
  id: string;
}

export interface HistorySnapshot {
  accountId: string;
  /** YYYY-MM-DD */
  asOf: string;
  balanceMinor: bigint;
}

export interface HistoryPoint {
  date: string;
  household: Totals;
  byMember: Record<string, Totals>;
}

/**
 * Every calendar date from start to end inclusive (YYYY-MM-DD). Empty if start is after end.
 */
export function dateRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

/**
 * Net worth for each date. An account counts from its first snapshot on, and on days without a snapshot its
 * most recent earlier balance carries forward. Snapshots before the first date seed that carry-forward.
 * @param accounts Accounts the viewer may see (visibility already applied).
 * @param snapshots Snapshots for those accounts, in any order.
 * @param dates Ascending dates to compute.
 * @param memberIds Members to report on every point.
 */
export function buildHistory(
  accounts: HistoryAccount[],
  snapshots: HistorySnapshot[],
  dates: string[],
  memberIds: string[] = [],
): HistoryPoint[] {
  const byAccount = new Map<string, HistorySnapshot[]>();
  for (const snapshot of snapshots) {
    const list = byAccount.get(snapshot.accountId) ?? [];
    list.push(snapshot);
    byAccount.set(snapshot.accountId, list);
  }
  for (const list of byAccount.values()) list.sort((a, b) => a.asOf.localeCompare(b.asOf));

  // One cursor per account walks forward through its snapshots as dates advance.
  const cursors = new Map<string, { index: number; balance: bigint | null }>();
  for (const account of accounts) cursors.set(account.id, { index: 0, balance: null });

  return dates.map((date) => {
    const current: NetWorthAccount[] = [];
    for (const account of accounts) {
      const list = byAccount.get(account.id) ?? [];
      const cursor = cursors.get(account.id) as { index: number; balance: bigint | null };
      while (cursor.index < list.length && (list[cursor.index] as HistorySnapshot).asOf <= date) {
        cursor.balance = (list[cursor.index] as HistorySnapshot).balanceMinor;
        cursor.index += 1;
      }
      if (cursor.balance !== null) current.push({ ...account, balanceMinor: cursor.balance });
    }
    const { household, byMember } = computeNetWorth(current, memberIds);
    return { date, household, byMember };
  });
}

/**
 * First date of a history range ending on `today`. Returns null for ALL (start at the earliest snapshot).
 * @param today YYYY-MM-DD in the household's time zone.
 */
export function rangeStart(today: string, range: "1M" | "3M" | "6M" | "1Y" | "ALL"): string | null {
  if (range === "ALL") return null;
  const date = new Date(`${today}T00:00:00Z`);
  if (range === "1Y") date.setUTCFullYear(date.getUTCFullYear() - 1);
  else date.setUTCMonth(date.getUTCMonth() - { "1M": 1, "3M": 3, "6M": 6 }[range]);
  return date.toISOString().slice(0, 10);
}
