import { type Database, schema } from "@emergencyfund/db";
import { and, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { Auth } from "../auth.js";

export interface HouseholdContext {
  Variables: {
    user: { id: string; name: string; email: string };
    householdId: string;
    memberId: string;
  };
}

/**
 * Require a signed-in user with an active household they are still a member of.
 * Responds 401 without a session and 403 if the active household is missing or not theirs.
 * Downstream handlers must scope every query by `c.var.householdId`.
 */
export function requireHousehold(auth: Auth, db: Database) {
  return createMiddleware<HouseholdContext>(async (c, next) => {
    const current = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!current) return c.json({ error: "unauthorized" }, 401);

    const householdId = current.session.activeHouseholdId;
    if (!householdId) return c.json({ error: "no_active_household" }, 403);

    const [membership] = await db
      .select({ id: schema.householdMember.id })
      .from(schema.householdMember)
      .where(
        and(eq(schema.householdMember.householdId, householdId), eq(schema.householdMember.userId, current.user.id)),
      )
      .limit(1);
    if (!membership) return c.json({ error: "forbidden" }, 403);

    c.set("user", { id: current.user.id, name: current.user.name, email: current.user.email });
    c.set("householdId", householdId);
    c.set("memberId", membership.id);
    await next();
  });
}
