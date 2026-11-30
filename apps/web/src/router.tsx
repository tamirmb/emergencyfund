import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, createRoute, createRouter, Outlet, redirect } from "@tanstack/react-router";
import { meQuery, UnauthorizedError } from "./lib/api";
import { LoginPage, SignupPage } from "./routes/auth";
import { DashboardPage } from "./routes/dashboard";
import { OAuthReturnPage } from "./routes/oauth";

interface RouterContext {
  queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: Outlet });

/** Resolves to true when the visitor has a valid session. */
async function isSignedIn(queryClient: QueryClient): Promise<boolean> {
  try {
    await queryClient.ensureQueryData(meQuery);
    return true;
  } catch (error) {
    if (error instanceof UnauthorizedError) return false;
    throw error;
  }
}

const guestOnly = async ({ context }: { context: RouterContext }) => {
  if (await isSignedIn(context.queryClient)) throw redirect({ to: "/" });
};

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  beforeLoad: guestOnly,
  component: LoginPage,
});
const signupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signup",
  beforeLoad: guestOnly,
  component: SignupPage,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context }) => {
    if (!(await isSignedIn(context.queryClient))) throw redirect({ to: "/login" });
  },
  component: Outlet,
});

const dashboardRoute = createRoute({ getParentRoute: () => appRoute, path: "/", component: DashboardPage });

const oauthRoute = createRoute({ getParentRoute: () => appRoute, path: "/oauth", component: OAuthReturnPage });

const routeTree = rootRoute.addChildren([loginRoute, signupRoute, appRoute.addChildren([dashboardRoute, oauthRoute])]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({ routeTree, context: { queryClient }, defaultPreload: "intent" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
