/**
 * Database schema. Auth tables follow the shape Better Auth expects; household tables are ours.
 * Column names are snake_case in Postgres (see `casing` in drizzle.config.ts and client.ts).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// ---------- Better Auth ----------

export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  ...timestamps,
});

export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Household the session is currently viewing. Membership is re-checked on every request. */
    activeHouseholdId: uuid().references(() => household.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [index().on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    ...timestamps,
  },
  (table) => [index().on(table.userId)],
);

export const verification = pgTable("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  ...timestamps,
});

// ---------- Households ----------

export const householdRole = pgEnum("household_role", ["owner", "member"]);

export const household = pgTable("household", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  /** ISO-4217 code. One base currency per household in v1. */
  baseCurrency: text().notNull().default("USD"),
  ...timestamps,
});

export const householdMember = pgTable(
  "household_member",
  {
    id: uuid().primaryKey().defaultRandom(),
    householdId: uuid()
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: householdRole().notNull().default("member"),
    displayName: text().notNull(),
    color: text().notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex().on(table.householdId, table.userId), index().on(table.userId)],
);

// ---------- Connections, accounts, balances ----------

export const provider = pgEnum("provider", ["plaid", "manual"]);
export const connectionStatus = pgEnum("connection_status", ["active", "needs_reauth", "error", "disconnected"]);
export const accountType = pgEnum("account_type", [
  "cash",
  "credit",
  "loan",
  "investment",
  "retirement",
  "property",
  "other",
]);
export const accountClassification = pgEnum("account_classification", ["asset", "liability"]);
/** What non-owner household members can see. See docs/SPEC.md "Visibility levels". */
export const accountVisibility = pgEnum("account_visibility", ["private", "summary", "balance", "full"]);
export const snapshotSource = pgEnum("snapshot_source", ["sync", "manual", "backfill"]);

/** A link to one institution through a data provider (a Plaid Item). */
export const connection = pgTable(
  "connection",
  {
    id: uuid().primaryKey().defaultRandom(),
    householdId: uuid()
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    createdByMemberId: uuid().references(() => householdMember.id, { onDelete: "set null" }),
    provider: provider().notNull(),
    providerItemId: text(),
    /** Provider access token, encrypted with APP_ENCRYPTION_KEY. Never log or return it. */
    accessTokenEnc: text(),
    institutionId: text(),
    institutionName: text(),
    status: connectionStatus().notNull().default("active"),
    errorCode: text(),
    lastSyncedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [index().on(table.householdId), uniqueIndex().on(table.provider, table.providerItemId)],
);

/** One financial account. Named financial_account to avoid clashing with Better Auth's account table. */
export const financialAccount = pgTable(
  "financial_account",
  {
    id: uuid().primaryKey().defaultRandom(),
    householdId: uuid()
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    connectionId: uuid()
      .notNull()
      .references(() => connection.id, { onDelete: "cascade" }),
    providerAccountId: text().notNull(),
    name: text().notNull(),
    officialName: text(),
    mask: text(),
    type: accountType().notNull(),
    subtype: text(),
    classification: accountClassification().notNull(),
    /** ISO-4217 code. */
    currency: text().notNull(),
    visibility: accountVisibility().notNull().default("balance"),
    isHidden: boolean().notNull().default(false),
    includeInNetWorth: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [index().on(table.householdId), uniqueIndex().on(table.connectionId, table.providerAccountId)],
);

/** Ownership share of an account per member, in basis points. Shares of one account sum to 10000. */
export const accountOwner = pgTable(
  "account_owner",
  {
    accountId: uuid()
      .notNull()
      .references(() => financialAccount.id, { onDelete: "cascade" }),
    memberId: uuid()
      .notNull()
      .references(() => householdMember.id, { onDelete: "cascade" }),
    shareBps: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.memberId] }),
    index().on(table.memberId),
    check("account_owner_share_bps_range", sql`${table.shareBps} between 1 and 10000`),
  ],
);

/** One balance per account per day. Liabilities are stored as positive amounts owed. */
export const balanceSnapshot = pgTable(
  "balance_snapshot",
  {
    accountId: uuid()
      .notNull()
      .references(() => financialAccount.id, { onDelete: "cascade" }),
    asOf: date({ mode: "string" }).notNull(),
    balanceMinor: bigint({ mode: "bigint" }).notNull(),
    availableMinor: bigint({ mode: "bigint" }),
    limitMinor: bigint({ mode: "bigint" }),
    source: snapshotSource().notNull(),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.accountId, table.asOf] })],
);
