/**
 * The single place that decides which accounts and balances a member may see.
 * Every read of accounts or balances for a viewer must go through loadViewableAccounts.
 */
import { type Database, schema } from "@emergencyfund/db";
import { and, desc, eq, inArray } from "drizzle-orm";

export interface Viewer {
  householdId: string;
  memberId: string;
}

export interface ViewableAccount {
  id: string;
  connectionId: string;
  institutionName: string | null;
  name: string;
  mask: string | null;
  type: (typeof schema.accountType.enumValues)[number];
  subtype: string | null;
  classification: "asset" | "liability";
  currency: string;
  visibility: (typeof schema.accountVisibility.enumValues)[number];
  includeInNetWorth: boolean;
  isHidden: boolean;
  owners: { memberId: string; shareBps: number }[];
  balanceMinor: bigint | null;
  asOf: string | null;
  isOwner: boolean;
  /** False for other members' `summary` accounts: counted in totals, but no name or balance is shown. */
  showDetail: boolean;
}

export interface ViewableAccounts {
  accounts: ViewableAccount[];
  /** Other members' private accounts. Not returned and not counted. */
  excludedPrivateCount: number;
}

/**
 * Load the accounts a viewer may see, each with ownership and its latest balance.
 * Owners always see their own accounts. Non-owners see `summary`, `balance`, and `full` accounts.
 */
export async function loadViewableAccounts(db: Database, viewer: Viewer): Promise<ViewableAccounts> {
  const rows = await db
    .select({
      id: schema.financialAccount.id,
      connectionId: schema.financialAccount.connectionId,
      institutionName: schema.connection.institutionName,
      name: schema.financialAccount.name,
      mask: schema.financialAccount.mask,
      type: schema.financialAccount.type,
      subtype: schema.financialAccount.subtype,
      classification: schema.financialAccount.classification,
      currency: schema.financialAccount.currency,
      visibility: schema.financialAccount.visibility,
      includeInNetWorth: schema.financialAccount.includeInNetWorth,
      isHidden: schema.financialAccount.isHidden,
    })
    .from(schema.financialAccount)
    .innerJoin(schema.connection, eq(schema.connection.id, schema.financialAccount.connectionId))
    .where(
      and(
        eq(schema.financialAccount.householdId, viewer.householdId),
        eq(schema.connection.householdId, viewer.householdId),
      ),
    )
    .orderBy(schema.financialAccount.createdAt);
  if (rows.length === 0) return { accounts: [], excludedPrivateCount: 0 };

  const accountIds = rows.map((row) => row.id);
  const [owners, latest] = await Promise.all([
    db
      .select({
        accountId: schema.accountOwner.accountId,
        memberId: schema.accountOwner.memberId,
        shareBps: schema.accountOwner.shareBps,
      })
      .from(schema.accountOwner)
      .where(inArray(schema.accountOwner.accountId, accountIds)),
    db
      .selectDistinctOn([schema.balanceSnapshot.accountId], {
        accountId: schema.balanceSnapshot.accountId,
        balanceMinor: schema.balanceSnapshot.balanceMinor,
        asOf: schema.balanceSnapshot.asOf,
      })
      .from(schema.balanceSnapshot)
      .where(inArray(schema.balanceSnapshot.accountId, accountIds))
      .orderBy(schema.balanceSnapshot.accountId, desc(schema.balanceSnapshot.asOf)),
  ]);

  const ownersByAccount = Map.groupBy(owners, (owner) => owner.accountId);
  const latestByAccount = new Map(latest.map((snapshot) => [snapshot.accountId, snapshot]));

  const accounts: ViewableAccount[] = [];
  let excludedPrivateCount = 0;
  for (const row of rows) {
    const accountOwners = (ownersByAccount.get(row.id) ?? []).map(({ memberId, shareBps }) => ({ memberId, shareBps }));
    const isOwner = accountOwners.some((owner) => owner.memberId === viewer.memberId);
    if (!isOwner && row.visibility === "private") {
      if (row.includeInNetWorth) excludedPrivateCount += 1;
      continue;
    }
    const snapshot = latestByAccount.get(row.id);
    accounts.push({
      ...row,
      owners: accountOwners,
      balanceMinor: snapshot?.balanceMinor ?? null,
      asOf: snapshot?.asOf ?? null,
      isOwner,
      showDetail: isOwner || row.visibility !== "summary",
    });
  }
  return { accounts, excludedPrivateCount };
}
