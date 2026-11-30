/** Pure net-worth math. Callers pass only accounts the viewer may see (see apps/api visibility module). */

export type Classification = "asset" | "liability";

export interface NetWorthAccount {
  classification: Classification;
  /** Current balance in minor units. Liabilities are positive amounts owed. */
  balanceMinor: bigint;
  includeInNetWorth: boolean;
  owners: { memberId: string; shareBps: number }[];
}

export interface Totals {
  assetsMinor: bigint;
  liabilitiesMinor: bigint;
  netWorthMinor: bigint;
}

export interface NetWorthResult {
  /** Every included account at 100%. */
  household: Totals;
  /** Each member's ownership share of every included account. */
  byMember: Record<string, Totals>;
}

const BPS_DENOMINATOR = 10_000n;

function emptyTotals(): Totals {
  return { assetsMinor: 0n, liabilitiesMinor: 0n, netWorthMinor: 0n };
}

function addTo(totals: Totals, classification: Classification, amount: bigint) {
  if (classification === "asset") {
    totals.assetsMinor += amount;
    totals.netWorthMinor += amount;
  } else {
    totals.liabilitiesMinor += amount;
    totals.netWorthMinor -= amount;
  }
}

/**
 * Compute household and per-member net worth.
 * Member shares truncate toward zero, so member totals can differ from the household total by a few minor units.
 * @param accounts Accounts the viewer may see.
 * @param memberIds Members to report, even if they own nothing.
 */
export function computeNetWorth(accounts: NetWorthAccount[], memberIds: string[] = []): NetWorthResult {
  const household = emptyTotals();
  const byMember: Record<string, Totals> = {};
  for (const memberId of memberIds) byMember[memberId] = emptyTotals();

  for (const account of accounts) {
    if (!account.includeInNetWorth) continue;
    addTo(household, account.classification, account.balanceMinor);
    for (const owner of account.owners) {
      byMember[owner.memberId] ??= emptyTotals();
      const share = (account.balanceMinor * BigInt(owner.shareBps)) / BPS_DENOMINATOR;
      addTo(byMember[owner.memberId] as Totals, account.classification, share);
    }
  }
  return { household, byMember };
}
