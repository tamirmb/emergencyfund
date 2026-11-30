# Roadmap

**Current focus: individual finance tracking (M1).** Shared finances (M2) build on the household model that already exists.
Anything after M2 is a rough direction.

## M0: Foundations

- [x] pnpm monorepo scaffold (`apps/api`, `apps/web`, `packages/shared`, `packages/db`, `packages/providers`)
- [x] Biome, Vitest, CI (lint, typecheck, test, build)
- [x] Docker image, `docker-compose.yml`, `.env.example`
- [x] Better Auth (email + password); a household is created on signup

## M1: Individual Net Worth

- [x] Schema and migrations for connections, accounts, ownership, visibility, and snapshots
- [x] Plaid Link flow, token encryption, account import
- [x] Net-worth math in `packages/shared` with unit tests
- [x] Re-auth (update mode) and connection health
- [x] Rate-limited "Refresh balances"
- [x] Authorization tests for household isolation
- [x] Bank-redirect (OAuth) institutions in Plaid Link
- [x] Disconnect a connection (removes the Plaid Item, which stops its monthly billing)
- [x] Daily scheduled sync (pg-boss) so balance history builds up
- [x] Net-worth history chart and change over a period (dev seed script for sandbox data)
- [ ] Rebuild past balances from Plaid transactions, so history starts on the day a bank is connected
- [ ] Manual accounts (property, vehicles, accounts Plaid can't reach)
- [ ] Hide an account or exclude it from net worth
- [ ] Dashboard UI redesign (maintainer-led)

## M2: Shared Finances

- [ ] Partner invites (new or existing user) and household switcher
- [ ] Ownership editing (joint accounts, share percentages)
- [ ] Visibility editing (private, summary, balance, full)
- [ ] Partner and Household scopes in the UI, per-member split
- [ ] E2E happy path for a two-person household

## Later (not yet planned)

- Transactions and more providers (SimpleFIN, CSV/OFX), data export
- Credit card settlement tracking and reminders
- Budgets and savings goals
- Hosted version and mobile apps (Expo)
