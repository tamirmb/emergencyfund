/** Maps Plaid account shapes to the normalized account model. Pure, no SDK calls. */
import { decimalToMinor } from "@emergencyfund/shared";
import type { AccountType, NormalizedAccount } from "../types.js";

/** Subset of Plaid's AccountBase that mapping needs. */
export interface PlaidAccountLike {
  account_id: string;
  name: string;
  official_name: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  balances: {
    current: number | null;
    available: number | null;
    limit: number | null;
    iso_currency_code: string | null;
    unofficial_currency_code: string | null;
  };
}

const retirementSubtypes = new Set([
  "401a",
  "401k",
  "403b",
  "403B",
  "457b",
  "ira",
  "keogh",
  "pension",
  "profit sharing plan",
  "retirement",
  "roth",
  "roth 401k",
  "sarsep",
  "sep ira",
  "simple ira",
  "thrift savings plan",
  "lif",
  "lira",
  "lrif",
  "lrsp",
  "prif",
  "rlif",
  "rrif",
  "rrsp",
]);

/** Map a Plaid type and subtype to our account type. */
export function mapAccountType(type: string, subtype: string | null): AccountType {
  switch (type) {
    case "depository":
      return "cash";
    case "credit":
      return "credit";
    case "loan":
      return "loan";
    case "investment":
    case "brokerage":
      return subtype && retirementSubtypes.has(subtype) ? "retirement" : "investment";
    default:
      return "other";
  }
}

/**
 * Normalize one Plaid account.
 * @param fallbackCurrency Used when Plaid reports no ISO currency (for example crypto with an unofficial code).
 */
export function mapPlaidAccount(account: PlaidAccountLike, fallbackCurrency = "USD"): NormalizedAccount {
  const type = mapAccountType(account.type, account.subtype);
  const currency = account.balances.iso_currency_code ?? fallbackCurrency;
  const toMinor = (value: number | null) => (value === null ? null : decimalToMinor(value, currency));
  return {
    providerAccountId: account.account_id,
    name: account.name,
    officialName: account.official_name,
    mask: account.mask,
    type,
    subtype: account.subtype,
    classification: type === "credit" || type === "loan" ? "liability" : "asset",
    currency,
    balanceMinor: toMinor(account.balances.current),
    availableMinor: toMinor(account.balances.available),
    limitMinor: toMinor(account.balances.limit),
  };
}
