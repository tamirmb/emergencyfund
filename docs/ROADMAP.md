# Roadmap

**Current focus: M0 + M1 only.** Anything after M1 is a rough direction and will be planned after M1 ships.

## M0: Foundations

- [x] pnpm monorepo scaffold (`apps/api`, `apps/web`, `packages/shared`, `packages/db`)
- [x] Biome, Vitest, CI (lint, typecheck, test, build)
- [x] Docker image, `docker-compose.yml`, `.env.example`
- [x] Better Auth (email + password); a household is created on signup
- [ ] Multiple households: create, switch (active household on the session), partner invite (new or existing user)

## M1: Net Worth Overview

- [x] Drizzle schema and migrations for connections, accounts, ownership, visibility, and snapshots
- [x] Plaid Link flow (sandbox), token encryption, account import
- [ ] Ownership and visibility step after connecting
- [ ] Manual accounts (create, update value)
- [ ] pg-boss daily sync (snapshot upsert and rate-limited "Refresh now" are done)
- [x] Re-auth (update mode) and connection health UI
- [x] Net-worth math in `packages/shared` with full unit tests
- [ ] Dashboard: history chart and period delta (scope switcher, headline, breakdown, and per-member split are done)
- [x] Authorization tests for household isolation
- [ ] E2E happy path (Playwright) for a two-person household on Plaid Sandbox

## Later (not yet planned)

- Transactions and more providers (SimpleFIN, CSV/OFX), data export
- Credit card settlement tracking and reminders
- Budgets and savings goals
- Hosted version and mobile apps (Expo)
