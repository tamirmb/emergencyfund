import { describe, expect, it } from "vitest";
import { generateBalanceSeries, type SeedInput } from "./history-seed.js";

const base: SeedInput = {
  accountId: "acc-1",
  type: "investment",
  anchorMinor: 1_000_000n,
  anchorDate: "2026-06-01",
  days: 90,
};

describe("generateBalanceSeries", () => {
  it("returns one ascending entry per day, ending the day before the anchor", () => {
    const series = generateBalanceSeries(base);
    expect(series).toHaveLength(90);
    expect(series.at(-1)?.asOf).toBe("2026-05-31");
    expect(series[0]?.asOf).toBe("2026-03-03");
    expect(series.map((entry) => entry.asOf)).toEqual([...series.map((entry) => entry.asOf)].sort());
  });

  it("is deterministic per account id", () => {
    expect(generateBalanceSeries(base)).toEqual(generateBalanceSeries(base));
    expect(generateBalanceSeries({ ...base, accountId: "acc-2" })).not.toEqual(generateBalanceSeries(base));
  });

  it("never produces negative investment, cash, or credit balances", () => {
    for (const type of ["investment", "retirement", "cash", "credit"] as const) {
      const series = generateBalanceSeries({ ...base, type, days: 365 });
      expect(series.every((entry) => entry.balanceMinor >= 0n)).toBe(true);
    }
  });

  it("shows more owed on a loan further back in time", () => {
    const series = generateBalanceSeries({ ...base, type: "loan", anchorMinor: 20_000_000n, days: 120 });
    expect(series[0]?.balanceMinor).toBeGreaterThan(20_000_000n);
  });
});
