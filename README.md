# EmergencyFund

A self-hostable, open-source personal finance app built for **households**: one person, or a couple managing
"mine, yours, and ours" across personal accounts, joint accounts, brokerages, and 401ks.

> Status: pre-alpha. Specs only, no code yet.

## What it will do

- **Net worth** for you, your partner, or your household, with history (Milestone 1)
- Bank connections via **Plaid**, plus manual accounts. More providers (SimpleFIN, CSV) are planned.
- Per-account privacy: each owner decides what their partner can see
- Later: transactions, credit card payment tracking, budgets, savings goals, and mobile apps

## Docs

- [Product spec](docs/SPEC.md)
- [Architecture & tech stack](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

## Development

Requires Node 22, pnpm, and Docker (Postgres runs in the compose `db` service).

```bash
pnpm install
cp .env.example .env   # set BETTER_AUTH_SECRET
pnpm dev               # starts the db container, then api + web at http://localhost:5173
pnpm --filter @emergencyfund/api seed:history   # optional: sample history for sandbox accounts
pnpm test
```

## Self-hosting (planned)

```bash
cp .env.example .env   # add your Plaid sandbox keys + APP_ENCRYPTION_KEY
docker compose up -d
```

Then open http://localhost:3000.

## Data providers & cost

You bring your own provider credentials. Plaid's Sandbox is free. New Plaid teams get a free Trial with up to 10
real institution connections, which is usually enough for one household. Manual accounts are always free.
See [SPEC §7](docs/SPEC.md#7-data-providers).

## License

[AGPL-3.0](LICENSE). You can self-host, modify, and share EmergencyFund freely. If you run a modified version as a
network service, you must make your source available to its users.
