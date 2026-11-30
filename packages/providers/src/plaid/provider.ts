/** Plaid implementation of LinkProvider. The only file that imports the Plaid SDK. */
import { PlaidClient, PlaidEnvironment, PlaidError } from "plaid";
import { type LinkProvider, ProviderError } from "../types.js";
import { mapPlaidAccount } from "./mapping.js";

export interface PlaidConfig {
  clientId: string;
  secret: string;
  env: "sandbox" | "production";
  clientName?: string;
}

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

    async createLinkToken({ clientUserId, accessToken }) {
      const response = await call(() =>
        client.link.createToken({
          client_name: config.clientName ?? "EmergencyFund",
          language: "en",
          country_codes: ["US"],
          user: { client_user_id: clientUserId },
          // Update mode takes the access token and no products.
          ...(accessToken
            ? { access_token: accessToken }
            : { products: ["transactions"], optional_products: ["investments", "liabilities"] }),
        }),
      );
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
  };
}
