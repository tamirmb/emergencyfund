/**
 * Remembers an in-progress Plaid Link session across the OAuth redirect.
 * Banks that log in on their own site send the browser away and back to /oauth, which must reopen Link with
 * the same token. Stored in localStorage; every access is guarded because storage can be unavailable.
 */
export type LinkMode = { kind: "new" } | { kind: "update"; connectionId: string };

interface PendingLink {
  token: string;
  mode: LinkMode;
}

const KEY = "emergencyfund.pending-plaid-link";

export function savePendingLink(pending: PendingLink): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    // Without storage, OAuth banks cannot resume; other banks are unaffected.
  }
}

export function loadPendingLink(): PendingLink | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PendingLink) : null;
  } catch {
    return null;
  }
}

export function clearPendingLink(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
