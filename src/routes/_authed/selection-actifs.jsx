import { t } from "@/i18n/core";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { ASSET_CLASSES, INSTRUMENTS, formatPrice, formatChange } from "@/lib/instruments";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { useTradingState } from "@/hooks/useTradingState";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { formatSpread, spreadPips } from "@/lib/pricing";


export const Route = createFileRoute("/_authed/selection-actifs")({
  head: () => ({ meta: [{ title: t("Sélection d'actifs · Fintex Capital") }] }),
  component: AssetSelectionPage,
});

const ALL = INSTRUMENTS.map((inst) => inst.symbol);
const SORTS = [
  { key: "name", label: "Nom (A–Z)" },
  { key: "spread", label: "Spread croissant" },
  { key: "change", label: "Variation" },
  { key: "price", label: "Prix" },
];

function AssetSelectionPage() {
  const { account } = useTradingState();
  const prices = useLivePrices(ALL);
  const changes = useLiveChanges();
  const [query, setQuery] = useState("");
  const [assetClass, setAssetClass] = useState("Tout");
  const [sort, setSort] = useState("name");

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = INSTRUMENTS.filter((inst) => {
      const matchesClass = assetClass === "Tout" || inst.assetClass === assetClass;
      const matchesTerm =
        !term || inst.symbol.toLowerCase().includes(term) || inst.name.toLowerCase().includes(term);
      return matchesClass && matchesTerm;
    });
    return [...filtered].sort((a, b) => {
      if (sort === "spread") return spreadPips(a.symbol, "prime") - spreadPips(b.symbol, "prime");
      if (sort === "change") return changes[b.symbol] - changes[a.symbol];
      if (sort === "price") return b.price - a.price;
      return a.symbol.localeCompare(b.symbol);
    });
  }, [query, assetClass, sort, changes]);

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Marchés"
        title="Sélection d'actifs"
        subtitle="Filtrez et recherchez parmi les instruments disponibles : forex, indices, métaux, énergies et crypto."
      />

      <div className="grid gap-3 lg:grid-cols-[1fr_220px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un symbole ou un nom (ex. XAU/USD, or, DAX…)"
            className="w-full border border-[#1F2937] bg-[#0B111C] py-2.5 pl-9 pr-3 text-[12px] text-[#F9FAFB] placeholder:text-[#6B7280] focus:border-[#10B981]/60 focus:outline-none"
          />
        </div>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          className="border border-[#1F2937] bg-[#0B111C] px-3 py-2.5 text-[12px] text-[#F9FAFB] focus:border-[#10B981]/60 focus:outline-none"
        >
          {SORTS.map((option) => (
            <option key={option.key} value={option.key}>
              Trier : {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {["Tout", ...ASSET_CLASSES].map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setAssetClass(name)}
            className={`border px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] ${
              assetClass === name
                ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <Panel title="Instruments" subtitle={`${rows.length} résultat(s)`} bodyClassName="">
          <div className="hidden grid-cols-[1.4fr_0.8fr_0.7fr_0.7fr_0.7fr_auto] gap-3 border-b border-[#1F2937] px-4 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] md:grid">
            <span>Instrument</span>
            <span className="text-right">Prix</span>
            <span className="text-right">Variation</span>
            <span className="text-right">Spread</span>
            <span className="text-right">Marge</span>
            <span />
          </div>

          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucun instrument ne correspond à la recherche.</p>
          ) : (
            rows.map((inst) => {
              const price = prices[inst.symbol];
              const positive = changes[inst.symbol] >= 0;
              return (
                <div
                  key={inst.symbol}
                  className="grid grid-cols-2 items-center gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0 md:grid-cols-[1.4fr_0.8fr_0.7fr_0.7fr_0.7fr_auto] md:gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{inst.symbol}</p>
                    <p className="truncate text-[9.5px] text-[#6B7280]">
                      {inst.name} · {inst.assetClass}
                    </p>
                  </div>
                  <p className="tnum text-right text-[11.5px] text-[#F9FAFB]">{formatPrice(price, inst.digits)}</p>
                  <p className={`tnum text-right text-[11px] font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                    {formatChange(changes[inst.symbol])}
                  </p>
                  <p className="tnum hidden text-right text-[11px] text-[#9CA3AF] md:block">
                    {formatSpread(inst.symbol, "prime", prices?.[inst.symbol])}
                  </p>
                  <p className="tnum hidden text-right text-[11px] text-[#9CA3AF] md:block">
                    {Math.round(inst.marginRate * 100)}%
                  </p>
                  <div className="flex items-center justify-end gap-1.5">
                    <Link
                      to="/alertes-trading"
                      search={{ symbol: inst.symbol }}
                      className="border border-[#1F2937] px-2 py-1 text-[9.5px] font-semibold uppercase tracking-wide text-[#9CA3AF] transition-colors hover:text-[#F9FAFB]"
                    >
                      Alerte
                    </Link>
                    <Link
                      to="/terminal"
                      search={{ symbol: inst.symbol }}
                      className="bg-[#10B981] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-wide text-[#06241A]"
                    >
                      Trader
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </Panel>
      </div>

    </AppShell>
  );
}