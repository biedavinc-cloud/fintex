// Worker entry: TanStack Start's request handler plus the scheduled risk engine (Cron Trigger).
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";

const handler = createStartHandler((ctx) => {
  for (const match of ctx.router.state.matches) {
    if (match.status === "error") console.error("route_error", match.routeId, match.error?.message ?? match.error);
  }
  return defaultStreamHandler(ctx);
});

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

export default {
  async fetch(request) {
    const response = await handler(request);
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },

  async scheduled(_event, _env, ctx) {
    const { runRiskSweep } = await import("@/lib/risk-sweep.server");
    ctx.waitUntil(
      runRiskSweep()
        .then((summary) => {
          if (summary.closed || summary.triggered || summary.errors) console.log("risk_sweep", JSON.stringify(summary));
        })
        .catch((error) => console.error("risk_sweep_failed", error?.message ?? error))
    );
  },
};
