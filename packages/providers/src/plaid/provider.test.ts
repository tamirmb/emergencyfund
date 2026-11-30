import { describe, expect, it } from "vitest";
import { buildLinkTokenRequest } from "./provider.js";

const base = { clientId: "id", secret: "secret", env: "sandbox" as const };

describe("buildLinkTokenRequest", () => {
  it("requests products for a new connection and omits redirect_uri when not configured", () => {
    const request = buildLinkTokenRequest(base, { clientUserId: "member-1" });
    expect(request).toMatchObject({
      user: { client_user_id: "member-1" },
      products: ["transactions"],
      optional_products: ["investments", "liabilities"],
    });
    expect(request).not.toHaveProperty("redirect_uri");
    expect(request).not.toHaveProperty("access_token");
  });

  it("includes the redirect URI for OAuth banks when configured", () => {
    const request = buildLinkTokenRequest(
      { ...base, redirectUri: "https://example.test/oauth" },
      { clientUserId: "member-1" },
    );
    expect(request.redirect_uri).toBe("https://example.test/oauth");
  });

  it("builds update mode with the access token, the redirect URI, and no products", () => {
    const request = buildLinkTokenRequest(
      { ...base, redirectUri: "https://example.test/oauth" },
      { clientUserId: "member-1", accessToken: "access-1" },
    );
    expect(request).toMatchObject({ access_token: "access-1", redirect_uri: "https://example.test/oauth" });
    expect(request).not.toHaveProperty("products");
  });
});
