// GET /api/candles?symbol=EUR/USD&tf=H1 — recent OHLC candles from the live feed (cached per timeframe).
import { createFileRoute } from "@tanstack/react-router";
import { getCandles } from "@/lib/market-data.server";

export const Route = createFileRoute("/api/candles")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        try {
          const candles = await getCandles(url.searchParams.get("symbol") ?? "", url.searchParams.get("tf") ?? "H1");
          return Response.json({ candles }, { headers: { "Cache-Control": "public, max-age=20" } });
        } catch (error) {
          return Response.json({ error: error?.message ?? "Erreur" }, { status: error?.status ?? 500 });
        }
      },
    },
  },
});
