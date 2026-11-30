import { type MeResponse, meResponseSchema } from "@emergencyfund/shared";
import { queryOptions } from "@tanstack/react-query";

export class UnauthorizedError extends Error {}

async function fetchMe(): Promise<MeResponse> {
  const response = await fetch("/api/me", { credentials: "include" });
  if (response.status === 401) throw new UnauthorizedError();
  if (!response.ok) throw new Error(`GET /api/me failed with ${response.status}`);
  return meResponseSchema.parse(await response.json());
}

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: fetchMe, staleTime: 60_000 });
