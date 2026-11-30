import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { completeLink } from "../components/plaid-connect";
import { clearPendingLink, loadPendingLink } from "../lib/pending-link";

/**
 * OAuth return page (PLAID_REDIRECT_URI). The bank's site sends the browser here; Link is reopened with the
 * saved token and the full redirect URL so Plaid can finish the session.
 */
export function OAuthReturnPage() {
  const [pending] = useState(loadPendingLink);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const done = async () => {
    clearPendingLink();
    await queryClient.invalidateQueries({ queryKey: ["net-worth"] });
    await navigate({ to: "/" });
  };

  const { open, ready } = usePlaidLink({
    token: pending?.token ?? null,
    receivedRedirectUri: window.location.href,
    onSuccess: async (publicToken) => {
      try {
        if (pending) await completeLink(pending.mode, publicToken);
        await done();
      } catch {
        clearPendingLink();
        setError("We couldn't finish connecting that account. Please try again from the dashboard.");
      }
    },
    onExit: done,
  });

  useEffect(() => {
    if (pending && ready) open();
  }, [pending, ready, open]);

  if (!pending || error) {
    return (
      <main className="mx-auto max-w-md space-y-3 px-4 py-20 text-center">
        <p className="text-stone-600">{error ?? "This bank connection session has expired."}</p>
        <Link to="/" className="font-medium text-brand">
          Back to dashboard
        </Link>
      </main>
    );
  }
  return <p className="py-20 text-center text-stone-500">Finishing your bank connection…</p>;
}
