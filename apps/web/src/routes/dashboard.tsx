import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui";
import { meQuery } from "../lib/api";
import { authClient } from "../lib/auth-client";

export function DashboardPage() {
  const { data: me } = useSuspenseQuery(meQuery);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const household = me.households.find((membership) => membership.householdId === me.activeHouseholdId);

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    await navigate({ to: "/login" });
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-brand">EmergencyFund</span>
            <span className="text-stone-300">/</span>
            <span className="text-sm text-stone-600">{household?.householdName}</span>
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

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-10">
        <section className="space-y-1">
          <p className="text-sm text-stone-500">Household net worth</p>
          <p className="text-4xl font-semibold tracking-tight text-stone-300">$—</p>
        </section>
        <section className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <h2 className="text-lg font-semibold">Connect your first account</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-stone-500">
            Link a bank, card, brokerage, or retirement account to start tracking your net worth, {me.user.name}.
          </p>
          <Button type="button" className="mt-6" disabled>
            Connect an account (coming soon)
          </Button>
        </section>
      </main>
    </div>
  );
}
