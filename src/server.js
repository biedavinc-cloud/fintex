// Worker entry (Workers and Pages advanced mode): TanStack Start's request handler, security headers,
// static-asset fallback for Pages, and the risk engine (Cron Trigger on Workers, piggybacked on traffic too).
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { AsyncLocalStorage } from "node:async_hooks";
import { langFromCookieHeader } from "@/i18n/core";
import { setRuntimeEnv } from "@/lib/env.server";
import { requestContexts, sweepRequests } from "@/lib/request-flags";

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

const STATIC = /^\/(assets\/|icons\/|favicon\.svg$|manifest\.webmanifest$|sw\.js$|offline\.html$|robots\.txt$|sitemap\.xml$|llms\.txt$|apple-touch-icon\.png$)/;

// Background work (stop-losses, pending orders, swaps, bots…) where no cron exists (Pages): one request every
// 20 s platform-wide wins a database claim and runs the sweep; that request then serves stored quotes without
// refreshing them, so that both never share one request's subrequest budget.
const SWEEP_SECONDS = 20;
let lastSweepCheck = 0;
async function maybeSweep(request, ctx) {
  const now = Date.now();
  if (!ctx?.waitUntil || now - lastSweepCheck < 5_000) return;
  lastSweepCheck = now;
  const { queryOne } = await import("@/lib/db.server");
  const won = await queryOne(
    `insert into market_feed_state (source, last_attempt) values ('risk_sweep', now())
     on conflict (source) do update set last_attempt = now()
       where market_feed_state.last_attempt < now() - make_interval(secs => $1)
     returning source`,
    [SWEEP_SECONDS]
  ).catch(() => null);
  if (!won) {
    await maybeCrmSweep(queryOne, ctx);
    return;
  }
  sweepRequests.add(request);
  ctx.waitUntil(
    import("@/lib/risk-sweep.server")
      .then(({ runRiskSweep }) => runRiskSweep())
      .catch((error) => console.error("risk_sweep_failed", error?.message ?? error))
  );
}

// CRM outbox retries and trader presence (offline after 5 minutes), every 15 s platform-wide, in a request of
// its own (separate subrequest budget from the risk sweep).
async function maybeCrmSweep(queryOne, ctx) {
  const won = await queryOne(
    `insert into market_feed_state (source, last_attempt) values ('crm_sweep', now())
     on conflict (source) do update set last_attempt = now()
       where market_feed_state.last_attempt < now() - interval '15 seconds'
     returning source`
  ).catch(() => null);
  if (!won) {
    await maybePartnerSweep(queryOne, ctx);
    return;
  }
  ctx.waitUntil(
    import("@/lib/crm.server")
      .then(async ({ flushCrmOutbox, sweepPresence }) => {
        await sweepPresence();
        await flushCrmOutbox({ limit: 8 });
        const { processCampaigns } = await import("@/lib/marketing.server");
        await processCampaigns({ batch: 10 });
      })
      .catch((error) => console.error("crm_sweep_failed", error?.message ?? error))
  );
}

// Partner programme (month closing, validations, referred clients still in progress), every 5 minutes.
async function maybePartnerSweep(queryOne, ctx) {
  const won = await queryOne(
    `insert into market_feed_state (source, last_attempt) values ('partner_sweep', now())
     on conflict (source) do update set last_attempt = now()
       where market_feed_state.last_attempt < now() - interval '5 minutes'
     returning source`
  ).catch(() => null);
  if (!won) return;
  ctx.waitUntil(
    import("@/lib/partners.server")
      .then(({ sweepPartners }) => sweepPartners())
      .then((summary) => {
        if (summary.closed || summary.validated) console.log("partner_sweep", JSON.stringify(summary));
      })
      .catch((error) => console.error("partner_sweep_failed", error?.message ?? error))
  );
}

const REF_COOKIE_AGE = 30 * 24 * 3600;
const refCookie = (code) => `fx_ref=${code}; Path=/; Max-Age=${REF_COOKIE_AGE}; SameSite=Lax; Secure; HttpOnly`;

async function serve(request, env, ctx) {
  setRuntimeEnv(env);
  if (ctx?.waitUntil) requestContexts.set(request, ctx);
  const url = new URL(request.url);
  // One public address: pages opened on *.pages.dev move (301) to the production domain (APP_URL).
  const canonical = env?.APP_URL ? (() => { try { return new URL(env.APP_URL); } catch { return null; } })() : null;
  if (
    canonical &&
    canonical.protocol === "https:" &&
    url.hostname.endsWith(".pages.dev") &&
    canonical.hostname !== url.hostname &&
    ["GET", "HEAD"].includes(request.method) &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/_serverFn")
  ) {
    return Response.redirect(`${canonical.origin}${url.pathname}${url.search}`, 301);
  }
  if (env?.ASSETS && STATIC.test(url.pathname)) {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) {
      // Fingerprinted bundles never change: cached for a year by browsers and the CDN.
      if (url.pathname.startsWith("/assets/")) {
        const headers = new Headers(asset.headers);
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        return new Response(asset.body, { status: asset.status, headers });
      }
      return asset;
    }
  }
  // Connected CRMs (REST API and signed webhook commands) and email unsubscribe links: plain HTTP endpoints.
  if (env?.DATABASE_URL && url.pathname.startsWith("/api/crm/v1/")) {
    const { handleCrmApi } = await import("@/lib/crm/api.server");
    return withSecurityHeaders(await handleCrmApi(request));
  }
  // Partner tracking link /r/CODE: counts the click, remembers the code for 30 days, opens the sign-up form.
  const tracked = url.pathname.match(/^\/r\/([A-Za-z0-9]{5,16})\/?$/);
  if (tracked && env?.DATABASE_URL && ["GET", "HEAD"].includes(request.method)) {
    const code = tracked[1].toUpperCase();
    const { queryOne } = await import("@/lib/db.server");
    const partner = await queryOne("update partners set clicks = clicks + 1 where code = $1 and status = 'active' returning code", [code]).catch(() => null);
    const headers = new Headers({ Location: partner ? `/register?ref=${code}` : "/", "Cache-Control": "no-store" });
    if (partner) headers.append("Set-Cookie", refCookie(code));
    return withSecurityHeaders(new Response(null, { status: 302, headers }));
  }
  if (env?.DATABASE_URL && url.pathname === "/api/unsubscribe") {
    const { handleUnsubscribe } = await import("@/lib/marketing.server");
    return withSecurityHeaders(await handleUnsubscribe(request));
  }
  if (env?.DATABASE_URL) {
    const { ensurePricing } = await import("@/lib/pricing.server");
    await ensurePricing();
    await maybeSweep(request, ctx);
  }

  return withSecurityHeaders(await handler(request));
}

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env, ctx) {
    // ?lang=en|fr (links from search engines, hreflang) wins over the cookie, and is remembered.
    const params = new URL(request.url).searchParams;
    const asked = params.get("lang");
    const lang = asked === "fr" || asked === "en" ? asked : langFromCookieHeader(request.headers.get("cookie"));
    // ?ref=CODE on any page (partner links): remembered like /r/CODE; the code is checked at sign-up.
    const ref = /^[A-Za-z0-9]{5,16}$/.test(params.get("ref") ?? "") ? params.get("ref").toUpperCase() : null;
    const response = await languageStore.run(lang, () => serve(request, env, ctx));
    if ((asked !== lang && !ref) || !(response.headers.get("content-type") ?? "").includes("text/html")) return response;
    const headers = new Headers(response.headers);
    if (asked === lang) headers.append("Set-Cookie", `fx_lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
    if (ref) headers.append("Set-Cookie", refCookie(ref));
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },

  async scheduled(_event, env, ctx) {
    setRuntimeEnv(env);
    const { runRiskSweep } = await import("@/lib/risk-sweep.server");
    const { ensurePricing } = await import("@/lib/pricing.server");
    await ensurePricing();
    ctx.waitUntil(
      import("@/lib/crm.server")
        .then(async ({ flushCrmOutbox, sweepPresence }) => {
          await sweepPresence();
          await flushCrmOutbox({ limit: 20 });
        })
        .catch((error) => console.error("crm_sweep_failed", error?.message ?? error))
    );
    ctx.waitUntil(
      import("@/lib/partners.server")
        .then(({ sweepPartners }) => sweepPartners())
        .catch((error) => console.error("partner_sweep_failed", error?.message ?? error))
    );
    ctx.waitUntil(
      runRiskSweep({ refresh: true })
        .then((summary) => {
          if (summary.closed || summary.triggered || summary.errors) console.log("risk_sweep", JSON.stringify(summary));
        })
        .catch((error) => console.error("risk_sweep_failed", error?.message ?? error))
    );
  },
};
