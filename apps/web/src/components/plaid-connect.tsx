import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { ApiError, apiFetch } from "../lib/api";
import { clearPendingLink, type LinkMode, savePendingLink } from "../lib/pending-link";
import { Button } from "./ui";

/**
 * Finish a successful Link session: exchange the public token for a new connection, or re-sync after update mode.
 * Shared by the buttons below and the /oauth return page.
 */
export async function completeLink(mode: LinkMode, publicToken: string | null): Promise<void> {
  if (mode.kind === "new" && publicToken) {
    await apiFetch("/api/connections/plaid/exchange", { method: "POST", body: { publicToken } });
  } else {
    await apiFetch("/api/connections/sync", { method: "POST" });
  }
}

/**
 * Opens Plaid Link. The link token is fetched on click, and Link opens as soon as its script is ready.
 * The session is saved so the /oauth page can resume it after a bank-site login.
 */
function usePlaidConnect() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<LinkMode>({ kind: "new" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    clearPendingLink();
    setToken(null);
    setBusy(false);
  }, []);

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: async (publicToken) => {
      setBusy(true);
      try {
        await completeLink(mode, publicToken);
      } catch {
        setError("We couldn't finish connecting that account. Please try again.");
      }
      reset();
      await queryClient.invalidateQueries({ queryKey: ["net-worth"] });
    },
    onExit: reset,
  });

  useEffect(() => {
    if (token && ready) open();
  }, [token, ready, open]);

  const start = useCallback(async (next: LinkMode) => {
    setError(null);
    setBusy(true);
    setMode(next);
    try {
      const path =
        next.kind === "new" ? "/api/connections/plaid/link-token" : `/api/connections/${next.connectionId}/link-token`;
      const { linkToken } = (await apiFetch(path, { method: "POST" })) as { linkToken: string };
      savePendingLink({ token: linkToken, mode: next });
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

/** Revokes a connection at Plaid and deletes it with its accounts and balance history, after confirmation. */
export function DisconnectButton({
  connectionId,
  institutionName,
}: {
  connectionId: string;
  institutionName: string | null;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function disconnect() {
    const name = institutionName ?? "this connection";
    if (!window.confirm(`Disconnect ${name}? Its accounts and balance history will be removed.`)) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/connections/${connectionId}`, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["net-worth"] });
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 403
          ? "Only the person who connected it can disconnect it."
          : "Couldn't disconnect. Please try again.",
      );
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={disconnect}
        disabled={busy}
        className="text-sm text-stone-400 hover:text-red-600 disabled:opacity-50"
      >
        {busy ? "Disconnecting…" : "Disconnect"}
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </span>
  );
}
