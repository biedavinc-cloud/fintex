// GET /api/candles?symbol=EUR/USD&tf=H1[&count=500][&before=<ms>] — OHLC candles from the market feed.
// Latest candles are cached; `before` returns older history (the chart loads it while scrolling back).
import { createFileRoute } from "@tanstack/react-router";
import { getCandles } from "@/lib/market-data.server";

export const Route = createFileRoute("/api/candles")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const count = Number(url.searchParams.get("count")) || 72;
        const beforeRaw = Number(url.searchParams.get("before"));
        const before = Number.isFinite(beforeRaw) && beforeRaw > 0 ? beforeRaw : null;
        try {
          const candles = await getCandles(url.searchParams.get("symbol") ?? "", url.searchParams.get("tf") ?? "H1", { count, before });
          return Response.json(
            { candles },
            { headers: { "Cache-Control": before ? "public, max-age=3600" : "public, max-age=20" } }
          );
        } catch (error) {
          return Response.json({ error: error?.message ?? "Erreur" }, { status: error?.status ?? 500 });
        }
      },
    },
  },
});
