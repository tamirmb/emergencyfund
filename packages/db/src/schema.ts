/**
 * Database schema. Auth tables follow the shape Better Auth expects; household tables are ours.
 * Column names are snake_case in Postgres (see `casing` in drizzle.config.ts and client.ts).
 */
import { boolean, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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
