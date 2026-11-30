/**
 * Development-only generator of plausible past daily balances, so the history chart has data before real
 * snapshots accumulate. Output is deterministic per account id. Never used by the running app.
 */

export type SeedAccountType = "cash" | "credit" | "loan" | "investment" | "retirement" | "property" | "other";

export interface SeedInput {
  accountId: string;
  type: SeedAccountType;
  /** Balance on `anchorDate` in minor units. Liabilities are positive amounts owed. */
  anchorMinor: bigint;
  /** Date of the real snapshot the series leads up to (YYYY-MM-DD). Not included in the output. */
  anchorDate: string;
  days: number;
}

/** Small deterministic PRNG (mulberry32) seeded from a string. */
function random(seedText: string): () => number {
  let seed = 0;
  for (const char of seedText) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Approximately normal noise with mean 0 and standard deviation 1. */
function normal(next: () => number): number {
  return next() + next() + next() + next() + next() + next() - 3;
}

/**
 * Generate `days` daily balances ending the day before `anchorDate`, walking backward from the anchor balance
 * with a shape that suits the account type (market moves, paydays, card cycles, loan amortization).
 * @return Ascending { asOf, balanceMinor } entries.
 */
export function generateBalanceSeries(input: SeedInput): { asOf: string; balanceMinor: bigint }[] {
  const next = random(input.accountId);
  const anchor = Number(input.anchorMinor);
  const scale = Math.max(Math.abs(anchor), 100_000);
  const series: { asOf: string; balanceMinor: bigint }[] = [];
  let value = anchor;
  const date = new Date(`${input.anchorDate}T00:00:00Z`);

  for (let step = 0; step < input.days; step++) {
    // `value` is the balance on `date`; compute the balance on the previous day.
    const day = date.getUTCDate();
    switch (input.type) {
      case "investment":
      case "retirement": {
        const dailyReturn = 0.07 / 365 + 0.009 * normal(next);
        const contribution = input.type === "retirement" && (day === 1 || day === 15) ? scale * 0.004 : 0;
        value = Math.max((value - contribution) / (1 + dailyReturn), 0);
        break;
      }
      case "cash": {
        const paycheck = scale * 0.06;
        value = day === 1 || day === 15 ? value - paycheck : value + (paycheck / 15) * (0.6 + next() * 0.8);
        value = Math.max(value, scale * 0.02);
        break;
      }
      case "credit": {
        // Balances build through the month and drop when paid on the 25th; going back, the 25th restores the peak.
        value = day === 25 ? scale * (0.5 + next() * 0.3) : Math.max(value - scale * 0.02 * (0.5 + next()), 0);
        break;
      }
      case "loan":
        value = day === 1 ? value * 1.004 : value;
        break;
      default:
        value = value / (1 + 0.03 / 365);
    }
    date.setUTCDate(date.getUTCDate() - 1);
    series.push({ asOf: date.toISOString().slice(0, 10), balanceMinor: BigInt(Math.round(value)) });
  }
  return series.reverse();
}
