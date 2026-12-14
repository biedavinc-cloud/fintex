import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { uiLocale } from "@/i18n/core";
import { formatMoney, formatPrice, getInstrument } from "@/lib/instruments";

// Recently closed trades: entry → exit and result. Choosing one shows its instrument, where the trade is drawn
// on the chart (entry and exit joined by a dashed line); "Détail" opens the full position record.
export default function ClosedTradesPanel({ trades = [], current, onSelect }) {
  const [onlyCurrent, setOnlyCurrent] = useState(false);
  const rows = (onlyCurrent ? trades.filter((trade) => trade.symbol === current) : trades).slice(0, 12);
  const when = (value) => (value ? new Date(value).toLocaleString(uiLocale(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  return (
    <div className="border border-ui-line bg-ui-panel">
      <div className="flex items-center justify-between border-b border-ui-line px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ui-muted">
          Trades clôturés <span className="text-ui-subtle">({trades.length})</span>
        </p>
        <label className="flex items-center gap-1.5 text-[9.5px] text-ui-subtle">
          <input type="checkbox" checked={onlyCurrent} onChange={(event) => setOnlyCurrent(event.target.checked)} />
          {`${current} seulement`}
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-6 text-center text-[11px] text-ui-subtle">Aucun trade clôturé pour le moment.</p>
      ) : (
        rows.map((trade) => {
          const inst = getInstrument(trade.symbol);
          const pnl = Number(trade.pnl ?? 0);
          return (
            <div key={trade.id} className="grid grid-cols-[1fr_auto] items-center gap-2 border-b border-ui-line/70 px-3 py-2 text-[11px]">
              <button type="button" onClick={() => onSelect?.(trade.symbol)} className="min-w-0 text-left" title="Afficher sur le graphique">
                <p className="truncate">
                  <span className="font-semibold text-ui-strong">{trade.symbol}</span>{" "}
                  <span className={trade.side === "buy" ? "text-[#10B981]" : "text-[#EF4444]"}>{trade.side === "buy" ? "Achat" : "Vente"}</span>{" "}
                  <span className="tnum text-ui-subtle">{trade.lots}</span>
                </p>
                <p className="tnum truncate text-[10px] text-ui-subtle">
                  {formatPrice(trade.entry_price, inst?.digits)} → {formatPrice(trade.close_price, inst?.digits)} · {when(trade.closed_at ?? trade.updated_date)}
                </p>
              </button>
              <div className="text-right">
                <p className={`tnum font-semibold ${pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                  {pnl >= 0 ? "+" : "−"}${formatMoney(Math.abs(pnl))}
                </p>
                <Link to="/details-position" search={{ id: trade.id }} className="text-[9.5px] text-ui-subtle underline-offset-2 hover:underline">
                  Détail
                </Link>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
