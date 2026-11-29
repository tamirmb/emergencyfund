# Roadmap

**Current focus: M0 + M1 only.** Anything after M1 is a rough direction and will be planned after M1 ships.

## M0: Foundations
- [ ] pnpm monorepo scaffold (`apps/api`, `apps/web`, `packages/shared`, `packages/db`, `packages/providers`)
- [ ] Biome, Vitest, TS project references, CI (lint, typecheck, test)
- [ ] Docker image, `docker-compose.yml`, `.env.example`
- [ ] Better Auth (email + password); a household is created on signup
- [ ] Multiple households: create, switch (active household on the session), partner invite (new or existing user)

## M1: Net Worth Overview
- [ ] Drizzle schema and migrations for connections, accounts, ownership, visibility, and snapshots
- [ ] Plaid Link flow (sandbox), token encryption, account import
- [ ] Ownership and visibility step after connecting
- [ ] Manual accounts (create, update value)
- [ ] pg-boss daily sync and snapshot upsert; "Refresh now"
- [ ] Re-auth (update mode) and connection health UI
- [ ] Net-worth math in `packages/shared` with full unit tests
- [ ] Dashboard: scope switcher (Me / Partner / Household), headline and delta, history chart, breakdown, per-member split
- [ ] Authorization tests for household isolation
- [ ] E2E happy path (Playwright) for a two-person household on Plaid Sandbox

## Later (not yet planned)
- Transactions and more providers (SimpleFIN, CSV/OFX), data export
- Credit card settlement tracking and reminders
- Budgets and savings goals
- Hosted version and mobile apps (Expo)
