import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { NetWorthOverview } from "../components/net-worth-overview";
import { ConnectAccountButton, DisconnectButton, ReconnectButton } from "../components/plaid-connect";
import { apiFetch, meQuery, netWorthQuery } from "../lib/api";
import { authClient } from "../lib/auth-client";

export function DashboardPage() {
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: netWorth } = useSuspenseQuery(netWorthQuery);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const household = me.households.find((membership) => membership.householdId === me.activeHouseholdId);

  const refresh = useMutation({
    mutationFn: () => apiFetch("/api/connections/sync", { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["net-worth"] }),
  });

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    await navigate({ to: "/login" });
  }

  const hasAccounts = netWorth.accounts.length > 0 || netWorth.summarized.length > 0;

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-semibold text-brand">EmergencyFund</span>
            <span className="text-stone-300">/</span>
            <span className="truncate text-sm text-stone-600">{household?.householdName}</span>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="flex size-8 items-center justify-center rounded-full text-sm font-medium text-white"
              style={{ backgroundColor: household?.color }}
              title={me.user.email}
            >
              {me.user.name.charAt(0).toUpperCase()}
            </span>
            <button type="button" onClick={signOut} className="text-sm text-stone-500 hover:text-stone-900">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-10 px-4 py-10">
        {hasAccounts ? (
          <NetWorthOverview data={netWorth} />
        ) : (
          <section className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
            <h2 className="text-lg font-semibold">Connect your first account</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-stone-500">
              Link a bank, card, brokerage, or retirement account to start tracking your net worth, {me.user.name}.
            </p>
            <div className="mt-6 flex justify-center">
              <ConnectAccountButton />
            </div>
          </section>
        )}

        {netWorth.connections.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-stone-500">Connections</h2>
              <button
                type="button"
                onClick={() => refresh.mutate()}
                disabled={refresh.isPending}
                className="text-sm text-stone-500 hover:text-stone-900 disabled:opacity-50"
              >
                {refresh.isPending ? "Refreshing…" : "Refresh balances"}
              </button>
            </div>
            <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
              {netWorth.connections.map((conn) => (
                <li key={conn.id} className="flex items-center gap-4 px-4 py-3 text-sm">
                  <span className="flex-1 font-medium">{conn.institutionName ?? "Connecting…"}</span>
                  {conn.status === "needs_reauth" ? (
                    <ReconnectButton connectionId={conn.id} />
                  ) : conn.status === "error" ? (
                    <span className="text-red-600">Sync failed</span>
                  ) : (
                    <span className="text-stone-500">
                      {conn.lastSyncedAt ? `Updated ${new Date(conn.lastSyncedAt).toLocaleString()}` : "Not synced yet"}
                    </span>
                  )}
                  <DisconnectButton connectionId={conn.id} institutionName={conn.institutionName} />
                </li>
              ))}
            </ul>
            <ConnectAccountButton label="Connect another account" />
          </section>
        )}
      </main>
    </div>
  );
}
