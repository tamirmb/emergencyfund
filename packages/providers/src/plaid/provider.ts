/** Plaid implementation of LinkProvider. The only file that imports the Plaid SDK. */
import { PlaidClient, PlaidEnvironment, PlaidError } from "plaid";
import { type LinkProvider, ProviderError } from "../types.js";
import { mapPlaidAccount } from "./mapping.js";

export interface PlaidConfig {
  clientId: string;
  secret: string;
  env: "sandbox" | "production";
  clientName?: string;
  /** Registered OAuth redirect URI (Plaid Dashboard). Required for banks that log in on their own site. */
  redirectUri?: string;
}

/** Products requested for new connections. Investments and liabilities attach only where the bank supports them. */
export const LINK_PRODUCTS = ["transactions"] as const;
export const LINK_OPTIONAL_PRODUCTS = ["investments", "liabilities"] as const;

/**
 * Build the /link/token/create request. Pure, so it can be unit tested without the SDK.
 * @param input.accessToken When set, builds an update-mode request (no products).
 */
export function buildLinkTokenRequest(config: PlaidConfig, input: { clientUserId: string; accessToken?: string }) {
  return {
    client_name: config.clientName ?? "EmergencyFund",
    language: "en",
    country_codes: ["US" as const],
    user: { client_user_id: input.clientUserId },
    ...(config.redirectUri ? { redirect_uri: config.redirectUri } : {}),
    // Update mode takes the access token and no products.
    ...(input.accessToken
      ? { access_token: input.accessToken }
      : { products: [...LINK_PRODUCTS], optional_products: [...LINK_OPTIONAL_PRODUCTS] }),
  };
}

/** Plaid codes meaning the Item no longer exists, so removal already happened. */
const alreadyRemovedCodes = new Set(["ITEM_NOT_FOUND", "INVALID_ACCESS_TOKEN"]);

const reauthCodes = new Set(["ITEM_LOGIN_REQUIRED", "PENDING_EXPIRATION", "PENDING_DISCONNECT", "ACCESS_NOT_GRANTED"]);

/** Convert SDK errors into ProviderError so callers never depend on Plaid error shapes. */
function toProviderError(error: unknown): ProviderError {
  if (error instanceof PlaidError) {
    const body = (error.body ?? {}) as { error_code?: string; error_message?: string };
    const providerCode = body.error_code ?? null;
    const message = body.error_message ?? error.message;
    if (providerCode && reauthCodes.has(providerCode))
      return new ProviderError("reauth_required", providerCode, message);
    if (providerCode === "RATE_LIMIT_EXCEEDED") return new ProviderError("rate_limited", providerCode, message);
    return new ProviderError("unknown", providerCode, message);
  }
  return new ProviderError("unknown", null, error instanceof Error ? error.message : String(error));
}

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw toProviderError(error);
  }
}

/** Create the Plaid provider. */
export function createPlaidProvider(config: PlaidConfig): LinkProvider {
  const client = new PlaidClient({
    environment: config.env === "production" ? PlaidEnvironment.Production : PlaidEnvironment.Sandbox,
    clientId: config.clientId,
    secret: config.secret,
  });

  return {
    id: "plaid",

    async createLinkToken(input) {
      const response = await call(() => client.link.createToken(buildLinkTokenRequest(config, input)));
      return response.link_token;
    },

    async exchangePublicToken(publicToken) {
      const response = await call(() => client.item.exchangePublicToken({ public_token: publicToken }));
      return { itemId: response.item_id, accessToken: response.access_token };
    },

    async fetchAccounts(accessToken) {
      // /accounts/get returns cached balances and is not billed per call, unlike /accounts/balance/get.
      const response = await call(() => client.accounts.get({ access_token: accessToken }));
      return {
        institutionId: response.item.institution_id ?? null,
        institutionName: response.item.institution_name ?? null,
        accounts: response.accounts.map((account) => mapPlaidAccount(account)),
      };
    },

    async removeItem(accessToken) {
      try {
        await call(() => client.item.remove({ access_token: accessToken }));
      } catch (error) {
        if (error instanceof ProviderError && error.providerCode && alreadyRemovedCodes.has(error.providerCode)) return;
        throw error;
      }
    },
  };
}
