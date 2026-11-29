/** Schemas and types shared by the API and its clients. */
import { z } from "zod";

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
