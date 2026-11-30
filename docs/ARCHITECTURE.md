# Architecture

> Status: draft v0.1 (2026-11-29). Decisions are recorded in section 9. Update it when a decision changes.

## 1. Tech Stack

| Layer            | Choice                                                                                                                                   | Why                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language         | **TypeScript** everywhere                                                                                                                | One language across web, API, and future mobile. Shared types and validation.                                                                                                  |
| Monorepo         | **pnpm workspaces** (+ Turborepo only if build times call for it)                                                                        | Simple, fast, and shares packages with the future Expo app.                                                                                                                    |
| API              | **Hono** on Node 22 LTS                                                                                                                  | Small, fast, and standards-based. The typed RPC client (`hono/client`) gives web and mobile end-to-end types without codegen. It can also emit OpenAPI later for a public API. |
| Validation       | **Zod**                                                                                                                                  | Shared request and response schemas in `packages/shared`.                                                                                                                      |
| Database         | **PostgreSQL 16+**                                                                                                                       | The same database for self-hosting and the future hosted version. Strong date and numeric support.                                                                             |
| ORM / migrations | **Drizzle ORM + drizzle-kit**                                                                                                            | SQL-first, typed, lightweight. Migrations are checked in.                                                                                                                      |
| Auth             | **Better Auth**                                                                                                                          | Self-hosted with TS-native sessions, email and password, passkeys, and an organization plugin (maps to households). It has an Expo integration for later.                      |
| Background jobs  | **pg-boss**                                                                                                                              | A Postgres-backed queue and cron, so there's no Redis to run. Handles the daily sync, webhook processing, and retries.                                                         |
| Web              | **React + Vite**, **TanStack Router + TanStack Query**                                                                                   | A SPA served by the API container. No SSR needed for an authenticated app. The same data layer patterns carry over to React Native.                                            |
| UI               | **Tailwind CSS + shadcn/ui (Radix)**, **Motion** for micro-interactions                                                                  | Accessible primitives, owned code, and easy to theme for a delightful feel.                                                                                                    |
| Charts           | **Recharts** (start); visx if more control is needed                                                                                     | Good enough for net-worth lines and breakdowns.                                                                                                                                |
| Money            | Integer minor units (`bigint`) + ISO-4217 currency code; formatted with `Intl.NumberFormat`                                              | No float errors.                                                                                                                                                               |
| Testing          | **Vitest** (unit + API integration against a real Postgres via testcontainers or a compose service), **Playwright** (E2E, M1 happy path) |                                                                                                                                                                                |
| Lint / format    | **Biome**                                                                                                                                | One fast tool.                                                                                                                                                                 |
| Mobile (later)   | **Expo (React Native)** in `apps/mobile`                                                                                                 | Reuses `packages/shared` and the typed API client.                                                                                                                             |

## 2. Repository Layout

```
apps/
  api/            # Hono server, jobs, provider adapters; also serves the built web app
  web/            # React + Vite SPA
  mobile/         # (later) Expo app
packages/
  shared/         # zod schemas, domain types, money utils, net-worth math (pure functions)
  db/             # drizzle schema, migrations, seed
  providers/      # (M1) provider interface + plaid, manual, (later) simplefin adapters
docs/
docker/
  Dockerfile
docker-compose.yml
.env.example
```

Put the net-worth calculation in `packages/shared` as **pure functions**, so it's easy to unit test and can run on any client.

## 3. Data Model (M1)

```
user                (Better Auth managed)
household           id, name, base_currency, created_at
household_member    id, household_id, user_id, role[owner|member], display_name, color
                    UNIQUE(household_id, user_id)   -- a user may have many rows (one per household)
session             (Better Auth) ... active_household_id
household_invite    id, household_id, email, token_hash, expires_at, accepted_at

connection          id, household_id, created_by_member_id,
                    provider[plaid|manual|simplefin], provider_item_id,
                    access_token_enc (text, "v1.<iv>.<tag>.<ct>"), institution_id, institution_name,
                    status[active|needs_reauth|error|disconnected], error_code,
                    last_synced_at, created_at

financial_account   id, household_id, connection_id, provider_account_id,   -- "account" is Better Auth's table
                    name, official_name, mask, type, subtype,
                    classification[asset|liability], currency,
                    visibility[private|summary|balance|full] (default balance),
                    is_hidden, include_in_net_worth, created_at
                    UNIQUE(connection_id, provider_account_id)

account_owner       account_id, member_id, share_bps (0-10000)
                    PK(account_id, member_id); shares per account sum to 10000

balance_snapshot    account_id, as_of (date), balance_minor (bigint),
                    available_minor, limit_minor, source[sync|manual|backfill]
                    PK(account_id, as_of)   -- upsert; last write of the day wins

sync_run            id, connection_id, started_at, finished_at, status, error
```

`type` uses a normalized internal enum: `cash | credit | loan | investment | retirement | property | other`.
Each provider adapter maps its own types into this enum.

### Net-worth computation (per viewer, per scope)

For each account the viewer is allowed to see (owner, or visibility is not `private`) and that is included in net worth:

- **Me:** `balance × viewer.share_bps / 10000`
- **Partner:** `balance × partner.share_bps / 10000` (only accounts visible to the viewer)
- **Household:** `balance` at 100%

Liabilities are stored as positive balances and subtracted. History is the same calculation over `balance_snapshot` grouped by date,
carrying the last known balance forward on days without a snapshot.

## 4. Provider Abstraction

```ts
interface FinancialProvider {
  id: 'plaid' | 'simplefin' | 'manual';
  createLinkSession?(member): Promise<{ token: string }>;
  exchange?(publicToken): Promise<{ itemId: string; accessToken: string; institution }>;
  fetchAccounts(conn): Promise<NormalizedAccount[]>;   // includes current balances
  fetchTransactions?(conn, cursor): Promise<...>;      // M2
  handleWebhook?(payload, headers): Promise<WebhookEffect>;
  remove?(conn): Promise<void>;
}
```

### Plaid specifics

- Flow: `/link/token/create` → Plaid Link in browser → `/item/public_token/exchange` → store the encrypted `access_token`.
- Products requested at Link: `transactions` (needed for M2 and lets Link initialize), plus `investments` and `liabilities` when available. **Verify the current product and billing rules in Plaid's docs before finalizing.** Each product may be billed separately.
- Daily balances: use `/accounts/get` (cached balances, refreshed by Plaid when it updates the Item). Use `/accounts/balance/get` (real-time, billed per call on paid plans) only for a user-initiated, rate-limited "Refresh now".
- Investments and retirement: balances come from `/accounts/get`. Holdings detail (`/investments/holdings/get`) comes later.
- Re-auth: on `ITEM_LOGIN_REQUIRED`, set `status=needs_reauth` and show a fix button that opens Link in update mode.
- Webhooks need a public HTTPS URL. Self-hosters on localhost rely on the scheduled sync. Webhooks are enabled only when `PUBLIC_URL` is set.
- Environments: `PLAID_ENV=sandbox|production`. Sandbox is free and the default.

### Net-worth history

`GET /api/net-worth/history?range=1M|3M|6M|1Y|ALL` builds one point per calendar day (in `SYNC_TIMEZONE`) with
`buildHistory` in `packages/shared`: each visible account counts from its first snapshot, and its last balance carries
forward over days without one. The latest snapshot before the range seeds the first day. The series starts at the
earliest snapshot when that is later than the range.

For development, `pnpm --filter @emergencyfund/api seed:history` generates plausible past balances per account type
(`source = "backfill"`), anchored on each account's oldest synced balance. It never overwrites real snapshots, is
deterministic per account, and refuses to run with `PLAID_ENV=production`.

## 5. Jobs (pg-boss)

pg-boss runs inside the API process (disable with `JOBS_ENABLED=false`) and keeps its tables in the `pgboss` schema of
the app database. Logic lives in `apps/api/src/jobs/daily-sync.ts`; `register.ts` only wires queues and workers.

| Queue             | Trigger                                                                                          | Notes                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `daily-sync`      | Cron `SYNC_CRON` (default `0 6 * * *`) in `SYNC_TIMEZONE` (default `UTC`), with `missed: "once"` | Enqueues `sync-connection` for every Plaid connection not yet synced today, skipping `needs_reauth` and `disconnected`. A run missed while the server was off is sent once on the next start. Re-running is a no-op. |
| `sync-connection` | Enqueued by `daily-sync`, singleton key `<connectionId>:<date>`                                  | Runs `syncConnection`. Retries 3 times with backoff on provider errors; re-auth and deleted connections do not retry.                                                                                                |

Snapshot dates are calendar days in `SYNC_TIMEZONE`, so manual refreshes and scheduled syncs on the same local day
update one row. Manual accounts will need a carry-forward step here once they exist.

## 6. Security

- `APP_ENCRYPTION_KEY` (32 bytes, base64) encrypts provider tokens with AES-256-GCM. Each value stores a key version, so the key can be rotated.
- Better Auth sessions use HTTP-only, SameSite=Lax cookies. Add CSRF protection on state-changing routes.
- Authorization is checked in one place. A request middleware resolves `active_household_id` from the session, **re-checks that the user is a member of it**, and attaches `{ householdId, memberId }` to the request context. Every query is scoped by that `householdId`. Visibility filtering lives in a single module with tests.
- Switching households updates `active_household_id` on the session, but only after a membership check. The web client clears its TanStack Query cache on switch.
- Never log access tokens, full account numbers, or raw provider payloads at info level.
- Rate-limit auth endpoints and "Refresh now".

## 7. Deployment

**Self-hosted (primary):**

- One Docker image (`apps/api` serves the API and the built `apps/web` static files) and Postgres, run with `docker compose up -d`.
- Configuration comes entirely from env vars (`.env.example` is provided). Migrations run automatically on container start.
- Works on a laptop, a home server (Unraid or a Synology NAS), or any VPS or PaaS that runs containers (Fly.io, Railway, Render, Hetzner, and others). Put a reverse proxy (Caddy) in front for TLS when exposed.
- Backups: document `pg_dump`, plus an in-app JSON export.

**Hosted (later):**

- The same image, plus managed Postgres, Plaid production credentials, transactional email, and web push. Multi-tenant by `household_id`, which the schema already supports.
- Mobile apps (Expo) talk to the same API using bearer-token sessions through Better Auth's Expo integration.

## 8. Local Development (planned)

```bash
pnpm install
docker compose up -d db
cp .env.example .env        # add PLAID_CLIENT_ID / PLAID_SECRET (sandbox)
pnpm db:migrate && pnpm db:seed
pnpm dev                    # api :3000, web :5173 (proxied)
```

## 9. Decision Log

| #   | Date       | Decision                                                                                                                                                                                                                         | Alternatives considered                                                                                                                                                                                                                                           |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 2026-11-29 | TypeScript monorepo (pnpm)                                                                                                                                                                                                       | Go or Rust backend: rejected because of the owner's familiarity with TS and sharing code with mobile                                                                                                                                                              |
| 2   | 2026-11-29 | PostgreSQL for self-hosted and hosted                                                                                                                                                                                            | SQLite: simpler locally, but would need a migration for the hosted version                                                                                                                                                                                        |
| 3   | 2026-11-29 | Hono API + React SPA, not Next.js                                                                                                                                                                                                | Next.js: SSR adds little to an authenticated app and couples the API to the web app, which mobile then has to work around                                                                                                                                         |
| 4   | 2026-11-29 | Per-account visibility with ownership shares                                                                                                                                                                                     | Fully transparent household; fully private with opt-in                                                                                                                                                                                                            |
| 5   | 2026-11-29 | pg-boss for jobs                                                                                                                                                                                                                 | BullMQ + Redis: an extra service to run                                                                                                                                                                                                                           |
| 6   | 2026-11-29 | Provider interface; Plaid + manual in M1, SimpleFIN next                                                                                                                                                                         | Plaid only                                                                                                                                                                                                                                                        |
| 7   | 2026-11-29 | Daily balance snapshots from the connection date for history                                                                                                                                                                     | Current balances only                                                                                                                                                                                                                                             |
| 8   | 2026-11-29 | License AGPL-3.0                                                                                                                                                                                                                 | MIT: would let closed hosted forks compete with the official hosted version                                                                                                                                                                                       |
| 9   | 2026-11-29 | Users can belong to many households; one active household per session, stored as `session.active_household_id`. Own `household` tables rather than the Better Auth organization plugin, for full control of the household model. | One household per user: simpler, but unrealistic for helping family members                                                                                                                                                                                       |
| 10  | 2026-11-29 | Vite SPA + Hono API rather than TanStack Start                                                                                                                                                                                   | Start: nice developer experience, but mobile and webhooks still need a plain HTTP API, SSR adds little behind a login, and jobs need a long-running worker. Revisit if a single deployable becomes important; the web app already uses TanStack Router and Query. |
