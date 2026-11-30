import { type AccountType, formatMinor, type NetWorthResponse } from "@emergencyfund/shared";
import { useState } from "react";
import { NetWorthHistory } from "./net-worth-history";

const typeLabels: Record<AccountType, string> = {
  cash: "Cash",
  investment: "Investments",
  retirement: "Retirement",
  property: "Property",
  other: "Other assets",
  credit: "Credit cards",
  loan: "Loans",
};
const typeOrder: AccountType[] = ["cash", "investment", "retirement", "property", "other", "credit", "loan"];

type Scope = "household" | string;

/** Headline net worth with a scope switcher (household or one member) and accounts grouped by type. */
export function NetWorthOverview({ data }: { data: NetWorthResponse }) {
  const [scope, setScope] = useState<Scope>("household");
  const members = [...data.members].sort((a, b) => Number(b.isViewer) - Number(a.isViewer));
  const memberById = new Map(data.members.map((member) => [member.memberId, member]));
  const totals = scope === "household" ? data.household : (memberById.get(scope)?.totals ?? data.household);
  const money = (minor: string | bigint) => formatMinor(minor, data.currency);

  const accounts = data.accounts.filter(
    (account) => scope === "household" || account.owners.some((owner) => owner.memberId === scope),
  );
  const summarized = data.summarized.filter((entry) => scope === "household" || entry.memberId === scope);
  const groups = typeOrder
    .map((type) => ({ type, accounts: accounts.filter((account) => account.type === type) }))
    .filter((group) => group.accounts.length > 0);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        {members.length > 1 && (
          <div className="inline-flex rounded-lg bg-stone-100 p-1 text-sm" role="tablist" aria-label="Net worth scope">
            {[
              { id: "household", label: "Household" },
              ...members.map((member) => ({
                id: member.memberId,
                label: member.isViewer ? "You" : member.displayName,
              })),
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={scope === option.id}
                onClick={() => setScope(option.id)}
                className={`rounded-md px-3 py-1.5 transition ${scope === option.id ? "bg-white font-medium shadow-sm" : "text-stone-500 hover:text-stone-900"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-1">
          <p className="text-sm text-stone-500">{scope === "household" ? "Household net worth" : "Net worth"}</p>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">{money(totals.netWorthMinor)}</p>
          <p className="text-sm text-stone-500 tabular-nums">
            {money(totals.assetsMinor)} in assets · {money(totals.liabilitiesMinor)} in debts
          </p>
        </div>
        {scope === "household" && members.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {members.map((member) => (
              <span
                key={member.memberId}
                className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm shadow-sm ring-1 ring-stone-200"
              >
                <span className="size-2 rounded-full" style={{ backgroundColor: member.color }} />
                {member.isViewer ? "You" : member.displayName}
                <span className="tabular-nums text-stone-500">{money(member.totals.netWorthMinor)}</span>
              </span>
            ))}
          </div>
        )}
        <Notices data={data} />
      </section>

      <NetWorthHistory memberId={scope === "household" ? null : scope} />

      <section className="space-y-6">
        {groups.map((group) => (
          <div key={group.type} className="space-y-2">
            <h3 className="text-sm font-medium text-stone-500">{typeLabels[group.type]}</h3>
            <ul className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {group.accounts.map((account) => {
                const share =
                  scope === "household" ? null : account.owners.find((owner) => owner.memberId === scope)?.shareBps;
                return (
                  <li key={account.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {account.name}
                        {account.mask && <span className="font-normal text-stone-400"> ••{account.mask}</span>}
                      </p>
                      <p className="flex items-center gap-1.5 text-sm text-stone-500">
                        {account.institutionName}
                        <OwnerDots owners={account.owners} memberById={memberById} />
                        {share !== undefined && share !== null && share < 10_000 && <span>· {share / 100}% yours</span>}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 tabular-nums ${account.classification === "liability" ? "text-stone-600" : "font-medium"}`}
                    >
                      {account.balanceMinor === null
                        ? "—"
                        : `${account.classification === "liability" ? "−" : ""}${money(account.balanceMinor)}`}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {summarized.map((entry) => (
          <div
            key={entry.memberId}
            className="flex items-center justify-between rounded-xl border border-dashed border-stone-300 px-4 py-3 text-sm"
          >
            <span className="text-stone-600">
              {memberById.get(entry.memberId)?.displayName}'s other accounts ({entry.count})
            </span>
            <span className="tabular-nums font-medium">{money(entry.netWorthMinor)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}

function OwnerDots({
  owners,
  memberById,
}: {
  owners: { memberId: string }[];
  memberById: Map<string, { displayName: string; color: string }>;
}) {
  if (memberById.size < 2) return null;
  return (
    <span
      className="flex -space-x-1"
      title={owners.map((owner) => memberById.get(owner.memberId)?.displayName).join(" & ")}
    >
      {owners.map((owner) => (
        <span
          key={owner.memberId}
          className="size-2.5 rounded-full ring-2 ring-white"
          style={{ backgroundColor: memberById.get(owner.memberId)?.color }}
        />
      ))}
    </span>
  );
}

function Notices({ data }: { data: NetWorthResponse }) {
  const notes: string[] = [];
  if (data.excludedPrivateCount > 0) {
    notes.push(
      `Excludes ${data.excludedPrivateCount} private ${data.excludedPrivateCount === 1 ? "account" : "accounts"}.`,
    );
  }
  if (data.excludedOtherCurrencyCount > 0) {
    notes.push(`${data.excludedOtherCurrencyCount} account(s) in other currencies aren't counted yet.`);
  }
  if (notes.length === 0) return null;
  return <p className="text-sm text-stone-500">{notes.join(" ")}</p>;
}
