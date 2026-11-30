/** Household domain operations used by auth hooks and routes. */
import { type Database, schema } from "@emergencyfund/db";
import { asc, eq } from "drizzle-orm";

const memberColors = ["#4f7cff", "#f2994a", "#27ae60", "#bb6bd9", "#eb5757", "#2d9cdb"];

/**
 * Create a household owned by the given user.
 * @param db Database.
 * @param owner The user who will own the household.
 * @param name Household name. Defaults to "<name>'s household".
 * @return The new household id.
 */
export async function createHousehold(
  db: Database,
  owner: { id: string; name: string },
  name?: string,
): Promise<string> {
  return db.transaction((tx) => insertHousehold(tx, owner, name));
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function insertHousehold(tx: Transaction, owner: { id: string; name: string }, name?: string) {
  const ownerName = owner.name.trim();
  const [created] = await tx
    .insert(schema.household)
    .values({ name: name ?? (ownerName ? `${ownerName}'s household` : "My household") })
    .returning({ id: schema.household.id });
  if (!created) throw new Error("failed to create household");
  await tx.insert(schema.householdMember).values({
    householdId: created.id,
    userId: owner.id,
    role: "owner",
    displayName: ownerName || "Me",
    color: memberColors[0] as string,
  });
  return created.id;
}

/**
 * Household a new session should start in: the user's oldest membership.
 * Creates a first household if the user has none (for example, right after sign-up).
 * The user row is locked so concurrent sign-ins cannot create duplicates.
 * @return Household id.
 */
export async function ensureDefaultHousehold(db: Database, userId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ id: schema.user.id, name: schema.user.name })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .for("update");
    if (!owner) throw new Error(`user ${userId} not found`);
    const [first] = await tx
      .select({ householdId: schema.householdMember.householdId })
      .from(schema.householdMember)
      .where(eq(schema.householdMember.userId, userId))
      .orderBy(asc(schema.householdMember.createdAt))
      .limit(1);
    return first?.householdId ?? insertHousehold(tx, owner);
  });
}

/** All households the user belongs to, oldest first. */
export async function listMemberships(db: Database, userId: string) {
  return db
    .select({
      householdId: schema.household.id,
      householdName: schema.household.name,
      memberId: schema.householdMember.id,
      role: schema.householdMember.role,
      displayName: schema.householdMember.displayName,
      color: schema.householdMember.color,
    })
    .from(schema.householdMember)
    .innerJoin(schema.household, eq(schema.household.id, schema.householdMember.householdId))
    .where(eq(schema.householdMember.userId, userId))
    .orderBy(asc(schema.householdMember.createdAt));
}
