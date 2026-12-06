import { Outlet, createFileRoute } from "@tanstack/react-router";

// Public marketing pages (home, accounts, markets, platforms): server-rendered, no sign-in required.
export const Route = createFileRoute("/_site")({
  component: Outlet,
});
