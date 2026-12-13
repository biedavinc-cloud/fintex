import { useMemo, useState } from "react";
import { useLiveChanges, useMarketQuotes } from "@/hooks/useLivePrices";
import { Search } from "lucide-react";
import { ASSET_CLASSES, formatPrice, INSTRUMENTS, formatChange } from "@/lib/instruments";

const CLASS_LABEL = { Forex: "Forex", Indices: "Indices", Metals: "Métaux", Energies: "Énergies", Crypto: "Crypto", Stocks: "Actions US" };

export default function MarketWatch({ prices, active, onSelect }) {
  const changes = useLiveChanges();
  const { quotes } = useMarketQuotes();
  const [query, setQuery] = useState("");
  const [assetClass, setAssetClass] = useState("all");

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return INSTRUMENTS.filter(
      (inst) =>
        (assetClass === "all" || inst.assetClass === assetClass) &&
        (!term || inst.symbol.toLowerCase().includes(term) || inst.name.toLowerCase().includes(term))
    );
  }, [query, assetClass]);

  return (
    <div className="flex h-full flex-col border border-ui-line bg-ui-panel">
      <div className="flex items-center justify-between border-b border-ui-line px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ui-muted">Cotations</p>
        <span className="text-[10px] text-ui-subtle">{rows.length}</span>
      </div>

      <div className="border-b border-ui-line p-2">
        <div className="flex items-center gap-2 border border-ui-line bg-ui-inset px-2 py-1.5">
          <Search className="h-3 w-3 text-ui-subtle" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un symbole"
            className="w-full bg-transparent text-[11.5px] text-ui-strong placeholder:text-ui-subtle focus:outline-none"
          />
        </div>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          {["all", ...ASSET_CLASSES].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setAssetClass(item)}
              className={`shrink-0 border px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] ${
                assetClass === item ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]" : "border-ui-line text-ui-muted hover:text-ui-strong"
              }`}
            >
              {item === "all" ? "Tout" : CLASS_LABEL[item] ?? item}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.map((inst) => {
          const price = prices[inst.symbol];
          const positive = changes[inst.symbol] >= 0;
          const isActive = active === inst.symbol;
          return (
            <button
              key={inst.symbol}
              type="button"
              onClick={() => onSelect(inst.symbol)}
              className={`flex w-full items-center justify-between gap-2 border-b border-ui-line/70 px-3 py-2 text-left transition-colors ${
                isActive ? "bg-ui-raised shadow-[inset_2px_0_0_#10B981]" : "hover:bg-ui-panel"
              }`}
            >
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[11.5px] font-semibold text-ui-strong">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      quotes[inst.symbol]?.market_open ? "bg-[#10B981]" : quotes[inst.symbol] ? "bg-[#F59E0B]" : "bg-ui-faint"
                    }`}
                    title={quotes[inst.symbol]?.market_open ? "Marché ouvert" : "Marché fermé"}
                  />
                  {inst.symbol}
                </p>
                <p className="truncate text-[9.5px] text-ui-subtle">{inst.name}</p>
              </div>
              <div className="text-right">
                <p className="tnum text-[11.5px] text-ui-strong">{formatPrice(price, inst.digits)}</p>
                <p className={`tnum text-[9.5px] ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                  {formatChange(changes[inst.symbol])}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}