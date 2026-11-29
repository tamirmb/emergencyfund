# CLAUDE.md

Context for AI coding agents working on **EmergencyFund** (AGPL-3.0). Current focus: **M1 Net Worth Overview only**.

## Read first
- `docs/SPEC.md`: product concepts (household, member, ownership, visibility) and current milestone scope
- `docs/ARCHITECTURE.md`: stack, data model, provider interface, decision log
- `docs/ROADMAP.md`: what's being built now (only build features in the current milestone)

## Stack (summary)
TypeScript monorepo (pnpm). Hono API (`apps/api`), React + Vite SPA (`apps/web`), Postgres + Drizzle (`packages/db`),
Better Auth, pg-boss jobs, Zod schemas in `packages/shared`, Tailwind + shadcn/ui, Vitest, Playwright, Biome.

## Non-negotiable rules
- **Money:** always integer minor units (`bigint` in the DB, `bigint`/branded type in TS) plus a currency code. Never use floats for amounts. Format only at the UI edge with `Intl.NumberFormat`.
- **Tenancy:** users can belong to multiple households. Every query is scoped by the session's **active** household, after re-checking membership in the auth middleware. Never trust a household or account id from the client without checking it.
- **Visibility:** all reads of accounts or balances for a viewer go through the single visibility module. Don't filter ad hoc.
- **Secrets:** provider access tokens are encrypted at rest. Never log tokens, account numbers, or raw provider payloads.
- **Providers:** provider-specific code lives only in `packages/providers/<name>`. The rest of the app uses the normalized `FinancialProvider` interface and internal account types.
- **Net-worth math** is pure functions in `packages/shared`, with unit tests for every rule change.
- Sync jobs must be idempotent (snapshot upsert keyed on `(account_id, as_of)`).

## Conventions
- Validate API input and output with Zod schemas from `packages/shared`.
- DB changes go through drizzle-kit migrations, which are checked in. Never edit an applied migration.
- Tests: colocated `*.test.ts`. Integration tests use a real Postgres. Use unique temp paths and DB schemas so tests can run in parallel.
- Commits: semantic format, all lowercase (for example, `feat(api): add plaid link token endpoint`). Branches are lowercase too.
- When an architectural decision changes, update the decision log in `docs/ARCHITECTURE.md`.

## Commands (planned; update once scaffolded)
```bash
pnpm dev          # run api + web
pnpm test         # vitest
pnpm lint         # biome
pnpm typecheck
pnpm db:migrate
```
