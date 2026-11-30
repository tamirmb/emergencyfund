import {
  type HistoryRange,
  type MeResponse,
  meResponseSchema,
  type NetWorthHistoryResponse,
  type NetWorthResponse,
  netWorthHistoryResponseSchema,
  netWorthResponseSchema,
} from "@emergencyfund/shared";
import { queryOptions } from "@tanstack/react-query";

export class UnauthorizedError extends Error {}

/** Non-2xx API response. `code` is the API's `error` field, for example `plaid_not_configured`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
  ) {
    super(`API request failed: ${status} ${code ?? ""}`.trim());
  }
}

/**
 * Call the API with the session cookie.
 * @return Parsed JSON body.
 */
export async function apiFetch(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
  const response = await fetch(path, {
    method: init.method ?? "GET",
    credentials: "include",
    headers: init.body === undefined ? {} : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (response.status === 401) throw new UnauthorizedError();
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(response.status, body?.error ?? null);
  }
  return response.json();
}

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async (): Promise<MeResponse> => meResponseSchema.parse(await apiFetch("/api/me")),
  staleTime: 60_000,
});

export const netWorthQuery = queryOptions({
  queryKey: ["net-worth"],
  queryFn: async (): Promise<NetWorthResponse> => netWorthResponseSchema.parse(await apiFetch("/api/net-worth")),
});

/** Keyed under ["net-worth"] so refreshing balances also refreshes history. */
export const historyQuery = (range: HistoryRange) =>
  queryOptions({
    queryKey: ["net-worth", "history", range],
    queryFn: async (): Promise<NetWorthHistoryResponse> =>
      netWorthHistoryResponseSchema.parse(await apiFetch(`/api/net-worth/history?range=${range}`)),
  });
