// GET /api/quotes — latest quote of every instrument (public market data, cached ~1 s at the edge).
// Answers from the stored quotes at once and refreshes the providers after the response (waitUntil), so a
// poll never waits for an external API. Only when the stored quotes are old (first visit after a quiet
// period) does it refresh before answering.
import { createFileRoute } from "@tanstack/react-router";
import { getMarketSnapshot, refreshMarketData } from "@/lib/market-data.server";
import { getPricing } from "@/lib/pricing";
import { requestContexts, sweepRequests } from "@/lib/request-flags";

const STALE_S = 10;

export const Route = createFileRoute("/api/quotes")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const sweeping = sweepRequests.has(request);
          const ctx = requestContexts.get(request);
          let snapshot = await getMarketSnapshot({ refresh: false });
          const reference = snapshot.quotes["BTC/USD"] ?? Object.values(snapshot.quotes).find(Boolean);
          const stale = !reference || reference.age > STALE_S;
          if (!sweeping) {
            if (stale || !ctx) snapshot = await getMarketSnapshot({ refresh: true });
            else ctx.waitUntil(refreshMarketData().catch((error) => console.error("market_refresh", error?.message ?? error)));
          }
          const fresh = !stale || !sweeping;
          return Response.json(
            { ...snapshot, pricing: getPricing(), server_time: new Date().toISOString() },
            { headers: { "Cache-Control": fresh ? "public, max-age=1, s-maxage=1" : "no-store" } }
          );
        } catch (error) {
          console.error("api_quotes", error?.message ?? error);
          // Coarse cause for monitoring (no internal detail).
          const kind = /subrequest/i.test(String(error?.message)) ? "subrequests" : /neon|postgres|database|fetch failed/i.test(String(error?.message)) ? "database" : "other";
          return Response.json({ error: "Flux de marché momentanément indisponible" }, { status: 503, headers: { "x-error-kind": kind } });
        }
      },
    },
  },
});
