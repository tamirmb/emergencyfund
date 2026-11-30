# CLAUDE.md

Context for AI coding agents working on **EmergencyFund** (AGPL-3.0). Current focus: **M1 individual net worth**. Shared finances (M2) come later; keep the household model intact but don't build partner features yet.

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

## Commands

```bash
pnpm dev           # starts the compose db, then api on :3000 (tsx watch) + web on :5173 (Vite, proxies /api)
pnpm db:up         # start only the Postgres container (pnpm db:down to stop it)
pnpm test          # vitest; api tests create a throwaway database per file
pnpm lint          # biome check (pnpm format to fix)
pnpm typecheck
pnpm build         # api bundle (esbuild) + web (vite)
pnpm db:generate   # drizzle-kit migration from packages/db/src/schema.ts
pnpm db:migrate    # apply migrations (the api also migrates on boot)
pnpm --filter @emergencyfund/api seed:history   # dev only: fake past balances for the history chart (--clear, --days, --email)
```

Tests need Postgres running (`pnpm db:up`). They connect with `TEST_DATABASE_ADMIN_URL`, which defaults to the compose `db` service (`postgres://emergencyfund:emergencyfund@localhost:5432/postgres`). The compose `app` service also binds :3000, so stop it (`docker compose stop app`) before `pnpm dev`.

## Gotchas

- Better Auth runs `user.create.after` hooks only after the sign-up transaction commits. The first household is created in the `session.create.before` hook instead (`ensureDefaultHousehold`).
- pnpm build scripts must be allowed in `pnpm-workspace.yaml` (`allowBuilds`).
- The Plaid SDK (v51+) is the new resource-based client (`client.accounts.get(...)`), not `PlaidApi` from older docs. Only `packages/providers/src/plaid/provider.ts` may import it.
- API tests use a fake `LinkProvider`. Run `pnpm --filter @emergencyfund/providers plaid:smoke` to check the adapter against the real Plaid Sandbox.
- Money crosses the API as decimal strings (`minorSchema`), since JSON has no bigint.
- Background jobs use pg-boss 12 (`apps/api/src/jobs`). Its API differs from older docs: `boss.work` handlers receive an array of jobs, and `schedule` takes `{ tz, missed }`.
- `packages/db` depends on `@opentelemetry/api` only so drizzle-orm resolves to one peer variant across workspaces (pg-boss pulls it in). Removing it causes duplicate-drizzle type errors.
