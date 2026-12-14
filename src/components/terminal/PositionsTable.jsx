import { formatMoney, formatPrice, getInstrument, positionPnl } from "@/lib/instruments";
import { bidAsk } from "@/lib/pricing";

export default function PositionsTable({ positions, prices, onClose, busyId, loading, tier = "prime", onSelect }) {
  return (
    <div className="border border-ui-line bg-ui-panel">
      <div className="flex items-center justify-between border-b border-ui-line px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ui-muted">
          Positions ouvertes <span className="text-ui-subtle">({positions.length})</span>
        </p>
        <span className="text-[9.5px] text-ui-subtle">P&amp;L en direct</span>
      </div>

      {loading ? (
        <div className="px-3 py-8 text-center text-[11px] text-ui-subtle">Chargement des positions…</div>
      ) : positions.length === 0 ? (
        <div className="px-3 py-10 text-center">
          <p className="text-[12px] text-ui-muted">Aucune position ouverte</p>
          <p className="mt-1 text-[10.5px] text-ui-subtle">Choisissez un instrument et passez votre premier ordre.</p>
        </div>
      ) : (
        <>
          <div className="hidden grid-cols-[1.2fr_0.7fr_0.6fr_0.9fr_0.9fr_0.9fr_auto] gap-2 border-b border-ui-line px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-ui-subtle md:grid">
            <span>Symbole</span>
            <span>Sens</span>
            <span>Lots</span>
            <span className="text-right">Entrée</span>
            <span className="text-right">Actuel</span>
            <span className="text-right">P&amp;L</span>
            <span />
          </div>

          {positions.map((position) => {
            const instrument = getInstrument(position.symbol);
            // P&L at the price a close would get: bid for a buy, ask for a sell (the server settles there).
            const mid = prices[position.symbol];
            const quote = mid ? bidAsk(position.symbol, mid, tier) : null;
            const current = quote ? (position.side === "buy" ? quote.bid : quote.ask) : position.entry_price;
            const pnl = positionPnl(position, current);
            const positive = pnl >= 0;
            return (
              <div
                key={position.id}
                className="grid grid-cols-2 items-center gap-2 border-b border-ui-line/70 px-3 py-2.5 md:grid-cols-[1.2fr_0.7fr_0.6fr_0.9fr_0.9fr_0.9fr_auto]"
              >
                <div className="min-w-0 cursor-pointer" onClick={() => onSelect?.(position.symbol)} title="Afficher sur le graphique">
                  <p className="truncate text-[11.5px] font-semibold text-ui-strong">{position.symbol}</p>
                  <p className="truncate text-[9.5px] text-ui-subtle">{instrument?.name}</p>
                </div>
                <span
                  className={`w-fit px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                    position.side === "buy" ? "bg-[#10B981]/15 text-[#10B981]" : "bg-[#EF4444]/15 text-[#EF4444]"
                  }`}
                >
                  {position.side}
                </span>
                <p className="tnum text-right text-[11px] text-ui-body md:text-left">{position.lots.toFixed(2)}</p>
                <p className="tnum hidden text-right text-[11px] text-ui-body md:block">
                  {formatPrice(position.entry_price, instrument?.digits ?? 2)}
                </p>
                <p className="tnum hidden text-right text-[11px] text-ui-strong md:block">
                  {formatPrice(current, instrument?.digits ?? 2)}
                </p>
                <p
                  className={`tnum text-right text-[11.5px] font-semibold ${
                    positive
                      ? "text-[#10B981] [text-shadow:0_0_14px_rgba(16,185,129,0.4)]"
                      : "text-[#EF4444] [text-shadow:0_0_14px_rgba(239,68,68,0.4)]"
                  }`}
                >
                  {positive ? "+" : "−"}${formatMoney(Math.abs(pnl))}
                </p>
                <button
                  type="button"
                  onClick={() => onClose(position)}
                  disabled={busyId === position.id}
                  className="col-span-2 justify-self-end border border-ui-line px-2.5 py-1 text-[10px] font-semibold text-ui-muted transition-colors hover:border-[#EF4444]/50 hover:text-[#EF4444] disabled:opacity-40 md:col-span-1"
                >
                  {busyId === position.id ? "Clôture…" : "Clôturer"}
                </button>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}