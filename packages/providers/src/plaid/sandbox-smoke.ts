/**
 * Exercises the Plaid adapter against the real Plaid Sandbox, without the Link UI.
 * Run: pnpm --filter @emergencyfund/providers plaid:smoke (reads PLAID_CLIENT_ID / PLAID_SECRET from the root .env).
 */
import { PlaidClient, PlaidEnvironment } from "plaid";
import { createPlaidProvider } from "./provider.js";

const clientId = process.env.PLAID_CLIENT_ID;
const secret = process.env.PLAID_SECRET;
if (!clientId || !secret) throw new Error("set PLAID_CLIENT_ID and PLAID_SECRET in .env");

const provider = createPlaidProvider({ clientId, secret, env: "sandbox" });
const sandbox = new PlaidClient({ environment: PlaidEnvironment.Sandbox, clientId, secret }).sandbox;

const linkToken = await provider.createLinkToken({ clientUserId: "sandbox-smoke" });
console.log("link token:", `${linkToken.slice(0, 20)}…`);

// ins_109508 is Plaid's sandbox "First Platypus Bank".
const { public_token } = await sandbox.createPublicToken({
  institution_id: "ins_109508",
  initial_products: ["transactions"],
});
const { accessToken } = await provider.exchangePublicToken(public_token);
const result = await provider.fetchAccounts(accessToken);
console.log("institution:", result.institutionName);
for (const account of result.accounts) {
  console.log(
    `  ${account.type.padEnd(10)} ${account.classification.padEnd(9)} ${account.name}: ${account.balanceMinor} ${account.currency}`,
  );
}
