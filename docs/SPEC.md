# Product Spec

> Status: draft v0.2 (2026-11-29). Product name: **EmergencyFund**. License: **AGPL-3.0**.
>
> **Current focus: individual finance tracking (M1).** Shared finances between partners come next (M2), built on the household model that already exists. Everything else in this spec is direction, not commitment.

## 1. Vision

A self-hostable, open-source personal finance app built for **households**, not just individuals.
Couples often split money across several places: a personal account for each partner, a joint account,
brokerages, and each partner's 401k. Most finance tools treat this as one person with many accounts, or
force full transparency. This app treats "mine", "yours", and "ours" as first-class ideas, so each
partner can see their own picture, their partner's (as far as the partner shares it), and the household as a whole.

The experience should feel calm and delightful: fast, clear, and kind. It should never feel like a spreadsheet you are failing at.

## 2. Principles

1. **Household-native.** Every feature works for one person and for a couple. Views are scoped to _Me_, _Partner_, or _Household_.
2. **Privacy is per account and set by its owner.** Sharing is explicit, easy to see, and reversible.
3. **Your data, your server.** You can run it fully self-hosted. There is no telemetry by default and no vendor lock-in. Export everything.
4. **Provider-agnostic.** Plaid is the first data provider, but it is never assumed. Manual accounts are always supported.
5. **Delight through clarity.** Show one obvious number first, then let the user drill in. Pair numbers with plain-language context ("up $1,240 since last month, mostly from your 401k").
6. **Correct money math.** Store amounts in integer minor units, never floats. Record the currency on every amount.

## 3. Personas

- **Solo user:** one person who connects their own accounts and wants net worth, budgets, and goals.
- **Couple, partially merged:** two personal accounts, one joint checking account, one joint credit card, separate 401ks, and maybe a shared brokerage. Each partner wants their own view plus a combined one. _This is the primary design target._
- **Self-hoster / tinkerer:** runs it on a home server or a cheap VPS and cares about setup taking under 10 minutes.

## 4. Core Concepts

| Concept              | Description                                                                                                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **User**             | A person who logs in.                                                                                                                                                                                                                                         |
| **Household**        | A group of 1 or more members (usually 1 or 2) that owns connections and accounts. A user can create and belong to **any number of households** (for example, their own plus a parent's). Most users will have exactly one, so the UI optimizes for that case. |
| **Active household** | The household the user is currently viewing. It's stored on the session, and all data is scoped to it. A household switcher appears only when the user belongs to more than one.                                                                              |
| **Member**           | A user's membership in one household, with a role, display name, color, and avatar. The same user can have a different display name and role in each household.                                                                                               |
| **Connection**       | A link to a data provider at one institution (a Plaid Item, a SimpleFIN account set, or "manual"). Created by one member.                                                                                                                                     |
| **Account**          | A single financial account: checking, savings, credit card, loan, brokerage, retirement, property, or other. It belongs to one connection.                                                                                                                    |
| **Ownership**        | Each account has 1 or more owning members with a share (default: 100% for a sole owner, an even split for joint owners). Individual net worth uses these shares.                                                                                              |
| **Visibility**       | Set by the account's owner(s) and applies to non-owners in the household. See below.                                                                                                                                                                          |
| **Balance snapshot** | One balance per account per day. This is the source of net-worth history.                                                                                                                                                                                     |

### Visibility levels (per account, for non-owners)

| Level     | What the partner sees                                | Counts in the partner's Household total? |
| --------- | ---------------------------------------------------- | ---------------------------------------- |
| `private` | Nothing                                              | No                                       |
| `summary` | Folded into a single "Alex's other accounts" line    | Yes                                      |
| `balance` | Account name, institution, and balance (the default) | Yes                                      |
| `full`    | Balance plus transactions (applies from M2 on)       | Yes                                      |

Joint accounts (2 or more owners) are always `full` for all of their owners. Because `private` accounts are excluded,
the Household total can differ between partners. The UI must say so honestly ("Excludes 1 private account").

## 5. Feature Areas (long-term)

1. **Net worth:** current and historical, by scope, account type, institution, and owner.
2. **Transactions:** sync, categorize, add rules, split, and mark as shared or personal.
3. **Credit card settlement:** track statement balance, due date, and minimum payment. Confirm each statement was paid in full by matching payment transactions from checking. Nudge before due dates.
4. **Budgets:** per member and per household. The budgeting style is deliberately deferred until after M1.
5. **Savings goals:** a target, a date, and linked account(s) or a virtual allocation, with projected completion. Goals can be shared.
6. **Couple fairness tools (stretch):** track shared expenses paid from personal accounts and settle up, or use proportional-to-income splits.
7. **Notifications:** email, web push, and later mobile push.
8. **Mobile apps:** iOS and Android for each partner (hosted era).

## 6. Net Worth Overview (detailed)

**Goal:** a household of one or two people can sign up, connect their banks via Plaid, add manual assets, and see current and historical net worth as _Me_, _Partner_, or _Household_.

**Delivery order:** M1 delivers this for **one person**: connecting, disconnecting, daily history, and manual accounts. M2 (shared finances) adds the partner stories below: invites, household switching, ownership and visibility editing, and the Partner and Household scopes. The data model, ownership math, and visibility filtering already support two members, so M2 is mostly invites and UI.

### User stories

- **Onboarding**
  - As a new user, I create an account (email and password; passkey optional) and a household is created for me.
  - As a household owner, I invite my partner by email or link. They join with their own login. If they already have an account, the invite adds this household to their existing households.
  - As a user, I can create another household and switch between my households. With only one household, no switcher is shown.
  - Accounts and connections belong to exactly one household. The same real-world account can't be linked into two households in v1.
- **Connecting accounts**
  - As a member, I connect an institution through Plaid Link. Accounts appear with their balances within seconds.
  - On connection, I am asked for each account: _Who owns this?_ (me, partner, or joint with a share) and _What can my partner see?_ Smart defaults keep this to one tap.
  - As a member, I add a manual account (house, car, a 401k Plaid can't reach, cash) with a value, and can update the value later.
  - As a member, I see the connection health (last synced, needs re-auth) and can fix it with one click through Plaid update mode.
  - As a member, I can hide an account or exclude it from net worth (for example, a business account).
- **Net worth dashboard**
  - The headline number shows net worth for the selected scope (Me, Partner, or Household) and the change over the selected period (1M, 3M, YTD, 1Y, All).
  - A line chart shows net worth over time from the daily snapshots. Assets and liabilities can be stacked.
  - A breakdown shows assets vs. liabilities, grouped by type (cash, investments, retirement, property, credit, loans) with drill-down to accounts.
  - A per-member split appears in the Household view (for example, "Alex 42% · Sam 38% · Joint 20%").
  - Balances refresh daily on a schedule. A manual "Refresh now" button is rate-limited.
- **Privacy**
  - As an owner, I can change any account's visibility at any time. My partner's view updates right away.

### Definition of done

- A household of 2 can complete the full flow against the Plaid **Sandbox**.
- A daily sync job writes one snapshot per account per day without duplicates (idempotent).
- Net worth math is covered by unit tests, including joint ownership shares, liabilities, `private` and `summary` visibility, and hidden accounts.
- Authorization tests prove that a user in two households never sees data from the inactive one, and never sees a household they aren't a member of.
- The app runs with `docker compose up` using only a `.env` file.

### Out of scope for M1

Transactions UI, budgets, goals, credit card settlement, multi-currency conversion (one base currency per household),
mobile apps, linking one account into several households, cross-household rollups, and providers other than Plaid and manual.

## 7. Data Providers

| Provider                                     | Coverage                                                    | Cost to a self-hoster                                                                                                           | Plan                                          |
| -------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **Plaid**                                    | Broad US/CA coverage, including investments and liabilities | Sandbox is free. New teams get a free **Trial** of 10 production Items (1 Item = 1 institution login). Beyond that, paid plans. | M1                                            |
| **Manual**                                   | Anything                                                    | Free                                                                                                                            | M1                                            |
| **SimpleFIN Bridge**                         | US/CA, read-only balances and transactions                  | User pays SimpleFIN directly (about $1.50/month or $15/year, to be verified)                                                    | M2 candidate. Cheapest path for self-hosters. |
| CSV/OFX import                               | Anything                                                    | Free                                                                                                                            | M2                                            |
| GoCardless Bank Account Data, Teller, others | EU/UK, US                                                   | Varies                                                                                                                          | Later, through the same provider interface    |

Each self-hoster brings their own provider credentials in `.env`. The future hosted version would use project-owned Plaid credentials.

## 8. Non-functional Requirements

- **Security:** provider access tokens are encrypted at rest (AES-256-GCM, key from env). Use HTTPS in any non-localhost deployment. Never log secrets or full account numbers.
- **Performance:** the dashboard renders in under 1 second for a household with 50 accounts and 5 years of daily snapshots.
- **Accessibility:** meet WCAG 2.2 AA. Charts must have table or text equivalents.
- **Portability:** export everything as JSON and CSV. Self-host without any proprietary service except the chosen data provider.
- **Responsiveness:** the web app is mobile-first. It is the mobile experience until the native apps ship.

## 9. Decisions & Open Questions

**Decided**

- Name: **EmergencyFund**.
- License: **AGPL-3.0**. Anyone who runs a modified version as a network service must publish their source.
- Users can create and belong to multiple households. One household is active per session.
- Budgeting style: deferred until after M1.

**Open**

- None blocking M1.
