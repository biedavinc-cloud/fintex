import { useQuery } from "@tanstack/react-query";
import { INSTRUMENTS } from "@/lib/instruments";
import { QUOTE_POLL_MS } from "@/lib/market";
import { setPricing } from "@/lib/pricing";

const BASE = INSTRUMENTS.reduce((acc, inst) => {
  acc[inst.symbol] = inst.price;
  return acc;
}, {});

async function fetchQuotes() {
  const response = await fetch("/api/quotes", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Flux de marché indisponible");
  const body = await response.json();
  // Spreads, commission and swaps set in the back-office reach open pages within one poll.
  if (body.pricing) setPricing(body.pricing);
  return body;
}

/**
 * The live market feed (/api/quotes), polled every second on the terminal (3 s elsewhere) and shared by every component on the page.
 * `quotes[symbol]` = { mid, bid, ask, change_pct, market_open, tradable, quote_time } or null.
 */
export function useMarketQuotes() {
  const { data, isError, isPending } = useQuery({
    queryKey: ["market", "quotes"],
    queryFn: fetchQuotes,
    // Every second on the terminal, every 3 s elsewhere, paused while the tab is hidden.
    refetchInterval: () => (typeof window !== "undefined" && window.location.pathname.startsWith("/terminal") ? QUOTE_POLL_MS : QUOTE_POLL_MS * 3),
    refetchIntervalInBackground: false,
    staleTime: QUOTE_POLL_MS / 2,
    retry: 1,
  });
  return { quotes: data?.quotes ?? {}, feed: data?.feed ?? null, isError, isLoading: isPending };
}

// Mid prices by symbol, for components that only need a number. An instrument without a quote yet is null
// (shown as "—"): no reference or simulated price is ever displayed as a market price.
// With { liveOnly: true }, only symbols whose market is open are returned (for anything that acts on a price).
export function useLivePrices(symbols, { liveOnly = false, freshOnly = false } = {}) {
  const { quotes } = useMarketQuotes();
  return symbols.reduce((acc, symbol) => {
    const quote = quotes[symbol];
    if (liveOnly) {
      if (quote?.market_open) acc[symbol] = quote.mid;
    } else if (freshOnly) {
      // A quote is shown when it is live, or when its market is closed (last price); a stale feed is hidden.
      acc[symbol] = quote && (quote.tradable || quote.market_open === false) ? quote.mid : null;
    } else {
      acc[symbol] = quote?.mid ?? null;
    }
    return acc;
  }, {});
}

export { BASE as BASE_PRICES };

// Daily change (%) by symbol from the live feed; null for an instrument without a live quote.
export function useLiveChanges() {
  const { quotes } = useMarketQuotes();
  return INSTRUMENTS.reduce((acc, inst) => {
    acc[inst.symbol] = quotes[inst.symbol]?.change_pct ?? null;
    return acc;
  }, {});
}
