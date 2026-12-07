// Worker entry (Workers and Pages advanced mode): TanStack Start's request handler, security headers,
// static-asset fallback for Pages, and the risk engine (Cron Trigger on Workers, piggybacked on traffic too).
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { AsyncLocalStorage } from "node:async_hooks";
import { langFromCookieHeader } from "@/i18n/core";
import { setRuntimeEnv } from "@/lib/env.server";

// The visitor's language for the whole request (server rendering, server functions), from the fx_lang cookie.
const languageStore = new AsyncLocalStorage();
globalThis.__fxGetLang = () => languageStore.getStore() ?? "en";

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

const STATIC = /^\/(assets\/|icons\/|favicon\.svg$|manifest\.webmanifest$|sw\.js$|offline\.html$|robots\.txt$|apple-touch-icon\.png$)/;

// Background work at most once a minute per isolate, so stop-losses also run where no cron exists (Pages).
let lastSweep = 0;
function maybeSweep(ctx) {
  const now = Date.now();
  if (!ctx?.waitUntil || now - lastSweep < 60_000) return;
  lastSweep = now;
  ctx.waitUntil(
    import("@/lib/risk-sweep.server")
      .then(({ runRiskSweep }) => runRiskSweep())
      .catch((error) => console.error("risk_sweep_failed", error?.message ?? error))
  );
}

async function serve(request, env, ctx) {
  setRuntimeEnv(env);
  const url = new URL(request.url);
  if (env?.ASSETS && STATIC.test(url.pathname)) {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;
  }
  if (env?.DATABASE_URL) {
    const { ensurePricing } = await import("@/lib/pricing.server");
    await ensurePricing();
    maybeSweep(ctx);
  }

  const response = await handler(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  fetch(request, env, ctx) {
    return languageStore.run(langFromCookieHeader(request.headers.get("cookie")), () => serve(request, env, ctx));
  },

  async scheduled(_event, env, ctx) {
    setRuntimeEnv(env);
    lastSweep = Date.now();
    const { runRiskSweep } = await import("@/lib/risk-sweep.server");
    const { ensurePricing } = await import("@/lib/pricing.server");
    await ensurePricing();
    ctx.waitUntil(
      runRiskSweep()
        .then((summary) => {
          if (summary.closed || summary.triggered || summary.errors) console.log("risk_sweep", JSON.stringify(summary));
        })
        .catch((error) => console.error("risk_sweep_failed", error?.message ?? error))
    );
  },
};
