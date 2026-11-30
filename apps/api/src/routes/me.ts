import type { Database } from "@emergencyfund/db";
import type { MeResponse } from "@emergencyfund/shared";
import { Hono } from "hono";
import type { Auth } from "../auth.js";
import { listMemberships } from "../households.js";
import { type HouseholdContext, requireHousehold } from "../middleware/household.js";

/** GET /api/me: the signed-in user, their active household, and all their households. */
export function meRoutes(auth: Auth, db: Database) {
  return new Hono<HouseholdContext>().use(requireHousehold(auth, db)).get("/", async (c) => {
    const body: MeResponse = {
      user: c.var.user,
      activeHouseholdId: c.var.householdId,
      households: await listMemberships(db, c.var.user.id),
    };
    return c.json(body);
  });
}
