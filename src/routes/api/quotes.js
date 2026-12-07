// GET /api/quotes — latest quote of every instrument (public market data, cached ~1 s at the edge).
import { createFileRoute } from "@tanstack/react-router";
import { getMarketSnapshot } from "@/lib/market-data.server";
import { getPricing } from "@/lib/pricing";

export const Route = createFileRoute("/api/quotes")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const snapshot = await getMarketSnapshot();
          return Response.json(
            { ...snapshot, pricing: getPricing(), server_time: new Date().toISOString() },
            { headers: { "Cache-Control": "public, max-age=1, s-maxage=1" } }
          );
        } catch (error) {
          console.error("api_quotes", error?.message ?? error);
          return Response.json({ error: "Flux de marché momentanément indisponible" }, { status: 503 });
        }
      },
    },
  },
});
