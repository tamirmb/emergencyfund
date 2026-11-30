import { describe, expect, it } from "vitest";
import { decimalToMinor, formatMinor } from "./money.js";
import { computeNetWorth, type NetWorthAccount } from "./net-worth.js";

const alex = "alex";
const sam = "sam";

function account(overrides: Partial<NetWorthAccount>): NetWorthAccount {
  return { classification: "asset", balanceMinor: 0n, includeInNetWorth: true, owners: [], ...overrides };
}

describe("computeNetWorth", () => {
  it("subtracts liabilities from assets", () => {
    const result = computeNetWorth([
      account({ balanceMinor: 100_000n, owners: [{ memberId: alex, shareBps: 10_000 }] }),
      account({ classification: "liability", balanceMinor: 25_000n, owners: [{ memberId: alex, shareBps: 10_000 }] }),
    ]);
    expect(result.household).toEqual({ assetsMinor: 100_000n, liabilitiesMinor: 25_000n, netWorthMinor: 75_000n });
    expect(result.byMember[alex]?.netWorthMinor).toBe(75_000n);
  });

  it("splits joint accounts by ownership share", () => {
    const result = computeNetWorth([
      account({
        balanceMinor: 100_000n,
        owners: [
          { memberId: alex, shareBps: 6_000 },
          { memberId: sam, shareBps: 4_000 },
        ],
      }),
      account({
        classification: "liability",
        balanceMinor: 10_000n,
        owners: [
          { memberId: alex, shareBps: 5_000 },
          { memberId: sam, shareBps: 5_000 },
        ],
      }),
    ]);
    expect(result.household.netWorthMinor).toBe(90_000n);
    expect(result.byMember[alex]?.netWorthMinor).toBe(55_000n);
    expect(result.byMember[sam]?.netWorthMinor).toBe(35_000n);
  });

  it("skips accounts excluded from net worth", () => {
    const result = computeNetWorth([
      account({ balanceMinor: 100n, includeInNetWorth: false, owners: [{ memberId: alex, shareBps: 10_000 }] }),
    ]);
    expect(result.household.netWorthMinor).toBe(0n);
    expect(result.byMember[alex]).toBeUndefined();
  });

  it("reports requested members with zero totals", () => {
    const result = computeNetWorth([], [alex, sam]);
    expect(result.byMember[sam]).toEqual({ assetsMinor: 0n, liabilitiesMinor: 0n, netWorthMinor: 0n });
  });

  it("handles negative asset balances such as overdrafts", () => {
    const result = computeNetWorth([
      account({ balanceMinor: -5_000n, owners: [{ memberId: alex, shareBps: 10_000 }] }),
    ]);
    expect(result.household.netWorthMinor).toBe(-5_000n);
  });
});

describe("money", () => {
  it("converts provider decimals to minor units without float drift", () => {
    expect(decimalToMinor(0.1 + 0.2, "USD")).toBe(30n);
    expect(decimalToMinor(1234.56, "USD")).toBe(123_456n);
    expect(decimalToMinor(1500, "JPY")).toBe(1_500n);
  });

  it("formats minor units", () => {
    expect(formatMinor("123456", "USD", "en-US")).toBe("$1,234.56");
    expect(formatMinor(-500n, "USD", "en-US")).toBe("-$5.00");
  });
});
