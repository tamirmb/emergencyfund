import { createAuthClient } from "better-auth/react";

/** Better Auth client. Requests go to /api/auth on the same origin (proxied by Vite in dev). */
export const authClient = createAuthClient({ baseURL: window.location.origin });
