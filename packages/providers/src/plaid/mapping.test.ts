import { describe, expect, it } from "vitest";
import { mapAccountType, mapPlaidAccount, type PlaidAccountLike } from "./mapping.js";

function plaidAccount(overrides: Partial<PlaidAccountLike>): PlaidAccountLike {
  return {
    account_id: "acc_1",
    name: "Checking",
    official_name: null,
    mask: "0000",
    type: "depository",
    subtype: "checking",
    balances: { current: 100, available: 90, limit: null, iso_currency_code: "USD", unofficial_currency_code: null },
    ...overrides,
  };
}

describe("mapAccountType", () => {
  it.each([
    ["depository", "checking", "cash"],
    ["credit", "credit card", "credit"],
    ["loan", "mortgage", "loan"],
    ["investment", "brokerage", "investment"],
    ["investment", "401k", "retirement"],
    ["investment", "roth", "retirement"],
    ["other", null, "other"],
  ])("%s/%s -> %s", (type, subtype, expected) => {
    expect(mapAccountType(type, subtype)).toBe(expected);
  });
});

describe("mapPlaidAccount", () => {
  it("converts balances to minor units", () => {
    const mapped = mapPlaidAccount(plaidAccount({}));
    expect(mapped).toMatchObject({
      classification: "asset",
      balanceMinor: 10_000n,
      availableMinor: 9_000n,
      limitMinor: null,
    });
  });

  it("treats credit cards as liabilities with the amount owed as balance", () => {
    const mapped = mapPlaidAccount(
      plaidAccount({
        type: "credit",
        subtype: "credit card",
        balances: {
          current: 410.25,
          available: 2000,
          limit: 2500,
          iso_currency_code: "USD",
          unofficial_currency_code: null,
        },
      }),
    );
    expect(mapped).toMatchObject({
      type: "credit",
      classification: "liability",
      balanceMinor: 41_025n,
      limitMinor: 250_000n,
    });
  });

  it("keeps a null balance when Plaid has none", () => {
    const mapped = mapPlaidAccount(
      plaidAccount({
        balances: {
          current: null,
          available: null,
          limit: null,
          iso_currency_code: null,
          unofficial_currency_code: "BTC",
        },
      }),
    );
    expect(mapped.balanceMinor).toBeNull();
    expect(mapped.currency).toBe("USD");
  });
});
