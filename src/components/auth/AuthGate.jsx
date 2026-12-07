import { redirect } from "@tanstack/react-router";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { authQuery } from "@/lib/AuthContext";

/**
 * The login gate for the pathless layout route src/routes/_authed.jsx: every route under src/routes/_authed/
 * requires a session. beforeLoad reads the visitor from the router context (the cached `authQuery`, shared
 * with useAuth()), so a child's loader never runs as an anonymous visitor. Signed out → /login?returnTo=…
 * Children read the visitor with `Route.useRouteContext().user`.
 */
export async function requireSignedIn({ context, location }) {
  // A /me outage is not a sign-out: it rejects here and reaches the error boundary ("Réessayer").
  const { user } = await context.queryClient.ensureQueryData(authQuery);
  // Back-office staff must confirm their authenticator code before anything else.
  if (user?.role === "staff_pending_mfa" && location.pathname !== "/verification-staff") {
    throw redirect({ to: "/verification-staff" });
  }
  if (user) return { user };
  throw redirect({ to: "/login", search: { returnTo: location.href } });
}

export function AuthGateError({ error }) {
  return <DefaultCatchBoundary error={error} />;
}
