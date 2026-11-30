import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { ApiError, apiFetch } from "../lib/api";
import { Button } from "./ui";

type Mode = { kind: "new" } | { kind: "update"; connectionId: string };

/**
 * Opens Plaid Link. New connections are exchanged and synced by the API; update mode (re-auth) is followed by a sync.
 * The link token is fetched on click, and Link opens as soon as its script is ready.
 */
function usePlaidConnect() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "new" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = useCallback(async () => {
    setToken(null);
    setBusy(false);
    await queryClient.invalidateQueries({ queryKey: ["net-worth"] });
  }, [queryClient]);

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: async (publicToken) => {
      setBusy(true);
      try {
        if (mode.kind === "new" && publicToken) {
          await apiFetch("/api/connections/plaid/exchange", { method: "POST", body: { publicToken } });
        } else {
          await apiFetch("/api/connections/sync", { method: "POST" });
        }
      } catch {
        setError("We couldn't finish connecting that account. Please try again.");
      }
      await finish();
    },
    onExit: () => {
      setToken(null);
      setBusy(false);
    },
  });

  useEffect(() => {
    if (token && ready) open();
  }, [token, ready, open]);

  const start = useCallback(async (next: Mode) => {
    setError(null);
    setBusy(true);
    setMode(next);
    try {
      const path =
        next.kind === "new" ? "/api/connections/plaid/link-token" : `/api/connections/${next.connectionId}/link-token`;
      const { linkToken } = (await apiFetch(path, { method: "POST" })) as { linkToken: string };
      setToken(linkToken);
    } catch (caught) {
      setBusy(false);
      setError(
        caught instanceof ApiError && caught.code === "plaid_not_configured"
          ? "Plaid isn't configured. Add PLAID_CLIENT_ID and PLAID_SECRET to your .env and restart the server."
          : "Couldn't start Plaid. Please try again.",
      );
    }
  }, []);

  return { start, busy, error };
}

/** Button that connects a new institution. */
export function ConnectAccountButton({ label = "Connect an account" }: { label?: string }) {
  const { start, busy, error } = usePlaidConnect();
  return (
    <div className="space-y-2">
      <Button type="button" onClick={() => start({ kind: "new" })} disabled={busy}>
        {busy ? "Connecting…" : label}
      </Button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Button that repairs a connection through Plaid Link update mode. */
export function ReconnectButton({ connectionId }: { connectionId: string }) {
  const { start, busy, error } = usePlaidConnect();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => start({ kind: "update", connectionId })}
        disabled={busy}
        className="text-sm font-medium text-brand hover:underline disabled:opacity-50"
      >
        {busy ? "Opening…" : "Reconnect"}
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </span>
  );
}
