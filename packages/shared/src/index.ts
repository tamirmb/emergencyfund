/** Schemas and types shared by the API and its clients. */
import { z } from "zod";

export * from "./history.js";
export * from "./money.js";
export * from "./net-worth.js";

export const householdRoleSchema = z.enum(["owner", "member"]);

export const householdMembershipSchema = z.object({
  householdId: z.string(),
  householdName: z.string(),
  memberId: z.string(),
  role: householdRoleSchema,
  displayName: z.string(),
  color: z.string(),
});
export type HouseholdMembership = z.infer<typeof householdMembershipSchema>;

/** Response of GET /api/me. */
export const meResponseSchema = z.object({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
  activeHouseholdId: z.string(),
  households: z.array(householdMembershipSchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** Integer minor units serialized as a decimal string (JSON has no bigint). */
export const minorSchema = z.string().regex(/^-?\d+$/);

export const accountTypeSchema = z.enum(["cash", "credit", "loan", "investment", "retirement", "property", "other"]);
export type AccountType = z.infer<typeof accountTypeSchema>;
export const visibilitySchema = z.enum(["private", "summary", "balance", "full"]);
export type Visibility = z.infer<typeof visibilitySchema>;
export const connectionStatusSchema = z.enum(["active", "needs_reauth", "error", "disconnected"]);

export const totalsSchema = z.object({
  assetsMinor: minorSchema,
  liabilitiesMinor: minorSchema,
  netWorthMinor: minorSchema,
});

export const netWorthAccountSchema = z.object({
  id: z.string(),
  connectionId: z.string(),
  institutionName: z.string().nullable(),
  name: z.string(),
  mask: z.string().nullable(),
  type: accountTypeSchema,
  subtype: z.string().nullable(),
  classification: z.enum(["asset", "liability"]),
  currency: z.string(),
  balanceMinor: minorSchema.nullable(),
  asOf: z.string().nullable(),
  owners: z.array(z.object({ memberId: z.string(), shareBps: z.number().int() })),
  visibility: visibilitySchema,
  isOwner: z.boolean(),
});
export type NetWorthAccountDto = z.infer<typeof netWorthAccountSchema>;

/** Response of GET /api/net-worth, already filtered to what the viewer may see. */
export const netWorthResponseSchema = z.object({
  currency: z.string(),
  household: totalsSchema,
  members: z.array(
    z.object({
      memberId: z.string(),
      displayName: z.string(),
      color: z.string(),
      isViewer: z.boolean(),
      totals: totalsSchema,
    }),
  ),
  accounts: z.array(netWorthAccountSchema),
  /** Accounts other members share as `summary`: counted in totals, shown as one line per owner. */
  summarized: z.array(z.object({ memberId: z.string(), count: z.number().int(), netWorthMinor: minorSchema })),
  /** Other members' `private` accounts, not counted in the viewer's totals. */
  excludedPrivateCount: z.number().int(),
  /** Accounts not in the household's base currency, not counted in totals (no FX conversion yet). */
  excludedOtherCurrencyCount: z.number().int(),
  connections: z.array(
    z.object({
      id: z.string(),
      institutionName: z.string().nullable(),
      status: connectionStatusSchema,
      lastSyncedAt: z.string().nullable(),
    }),
  ),
});
export type NetWorthResponse = z.infer<typeof netWorthResponseSchema>;

export const exchangePublicTokenSchema = z.object({ publicToken: z.string().min(1) });

export const historyRangeSchema = z.enum(["1M", "3M", "6M", "1Y", "ALL"]);
export type HistoryRange = z.infer<typeof historyRangeSchema>;

/** Response of GET /api/net-worth/history. One point per calendar day, oldest first. */
export const netWorthHistoryResponseSchema = z.object({
  currency: z.string(),
  range: historyRangeSchema,
  points: z.array(
    z.object({
      date: z.string(),
      household: totalsSchema,
      members: z.record(z.string(), minorSchema),
    }),
  ),
});
export type NetWorthHistoryResponse = z.infer<typeof netWorthHistoryResponseSchema>;
