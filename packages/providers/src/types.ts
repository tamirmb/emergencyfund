/** Provider-neutral types. App code depends on these, never on a provider SDK. */

export type ProviderId = "plaid";
export type AccountType = "cash" | "credit" | "loan" | "investment" | "retirement" | "property" | "other";

export interface NormalizedAccount {
  providerAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: AccountType;
  subtype: string | null;
  classification: "asset" | "liability";
  currency: string;
  /** Minor units; null when the provider has no current balance. Liabilities are positive amounts owed. */
  balanceMinor: bigint | null;
  availableMinor: bigint | null;
  limitMinor: bigint | null;
}

export interface FetchAccountsResult {
  institutionId: string | null;
  institutionName: string | null;
  accounts: NormalizedAccount[];
}

/** A provider that links institutions through a hosted flow (Plaid Link). */
export interface LinkProvider {
  readonly id: ProviderId;
  /**
   * Create a token for the provider's link UI.
   * @param input.clientUserId Stable, non-identifying id for the end user.
   * @param input.accessToken When set, opens update mode to repair an existing connection.
   */
  createLinkToken(input: { clientUserId: string; accessToken?: string }): Promise<string>;
  exchangePublicToken(publicToken: string): Promise<{ itemId: string; accessToken: string }>;
  fetchAccounts(accessToken: string): Promise<FetchAccountsResult>;
  /** Revoke the connection at the provider. Resolves if it is already gone. */
  removeItem(accessToken: string): Promise<void>;
}

export type ProviderErrorCode = "reauth_required" | "rate_limited" | "unknown";

/** Normalized provider failure. `providerCode` keeps the raw code for display and debugging. */
export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    readonly providerCode: string | null,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
