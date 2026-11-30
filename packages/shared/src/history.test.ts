import { describe, expect, it } from "vitest";
import { buildHistory, dateRange, type HistoryAccount, rangeStart } from "./history.js";

const alex = "alex";
const sam = "sam";
const checking: HistoryAccount = {
  id: "chk",
  classification: "asset",
  includeInNetWorth: true,
  owners: [{ memberId: alex, shareBps: 10_000 }],
};
const card: HistoryAccount = {
  id: "cc",
  classification: "liability",
  includeInNetWorth: true,
  owners: [{ memberId: alex, shareBps: 10_000 }],
};

const net = (points: ReturnType<typeof buildHistory>) => points.map((point) => point.household.netWorthMinor);

describe("dateRange", () => {
  it("includes both ends and crosses month boundaries", () => {
    expect(dateRange("2026-01-30", "2026-02-02")).toEqual(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"]);
  });

  it("is empty when start is after end", () => {
    expect(dateRange("2026-02-02", "2026-02-01")).toEqual([]);
  });
});

describe("buildHistory", () => {
  it("carries the last balance forward over days without a snapshot", () => {
    const points = buildHistory(
      [checking],
      [
        { accountId: "chk", asOf: "2026-01-01", balanceMinor: 100n },
        { accountId: "chk", asOf: "2026-01-03", balanceMinor: 300n },
      ],
      dateRange("2026-01-01", "2026-01-04"),
    );
    expect(net(points)).toEqual([100n, 100n, 300n, 300n]);
  });

  it("seeds the first day from a snapshot before the range", () => {
    const points = buildHistory(
      [checking],
      [{ accountId: "chk", asOf: "2025-12-15", balanceMinor: 500n }],
      dateRange("2026-01-01", "2026-01-02"),
    );
    expect(net(points)).toEqual([500n, 500n]);
  });

  it("counts an account only from its first snapshot", () => {
    const points = buildHistory(
      [checking, card],
      [
        { accountId: "chk", asOf: "2026-01-01", balanceMinor: 1_000n },
        { accountId: "cc", asOf: "2026-01-02", balanceMinor: 250n },
      ],
      dateRange("2026-01-01", "2026-01-02"),
    );
    expect(net(points)).toEqual([1_000n, 750n]);
    expect(points[1]?.household.liabilitiesMinor).toBe(250n);
  });

  it("accepts snapshots in any order", () => {
    const points = buildHistory(
      [checking],
      [
        { accountId: "chk", asOf: "2026-01-02", balanceMinor: 200n },
        { accountId: "chk", asOf: "2026-01-01", balanceMinor: 100n },
      ],
      dateRange("2026-01-01", "2026-01-02"),
    );
    expect(net(points)).toEqual([100n, 200n]);
  });

  it("applies ownership shares per member and skips excluded accounts", () => {
    const joint: HistoryAccount = {
      ...checking,
      owners: [
        { memberId: alex, shareBps: 5_000 },
        { memberId: sam, shareBps: 5_000 },
      ],
    };
    const excluded: HistoryAccount = { ...checking, id: "biz", includeInNetWorth: false };
    const points = buildHistory(
      [joint, excluded],
      [
        { accountId: "chk", asOf: "2026-01-01", balanceMinor: 1_000n },
        { accountId: "biz", asOf: "2026-01-01", balanceMinor: 9_999n },
      ],
      ["2026-01-01"],
      [alex, sam],
    );
    expect(points[0]?.household.netWorthMinor).toBe(1_000n);
    expect(points[0]?.byMember[alex]?.netWorthMinor).toBe(500n);
    expect(points[0]?.byMember[sam]?.netWorthMinor).toBe(500n);
  });

  it("returns zero totals before any account has data", () => {
    const points = buildHistory(
      [checking],
      [{ accountId: "chk", asOf: "2026-01-05", balanceMinor: 1n }],
      ["2026-01-01"],
    );
    expect(net(points)).toEqual([0n]);
  });
});

describe("rangeStart", () => {
  it("steps back by months or a year, and is open-ended for ALL", () => {
    expect(rangeStart("2026-03-31", "1M")).toBe("2026-03-03");
    expect(rangeStart("2026-11-29", "3M")).toBe("2026-08-29");
    expect(rangeStart("2026-11-29", "1Y")).toBe("2025-11-29");
    expect(rangeStart("2026-11-29", "ALL")).toBeNull();
  });
});
