import { formatMoney, formatPrice, getInstrument, positionPnl } from "@/lib/instruments";

export default function PositionsTable({ positions, prices, onClose, busyId, loading }) {
  return (
    <div className="border border-[#1F2937] bg-[#111827]">
      <div className="flex items-center justify-between border-b border-[#1F2937] px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9CA3AF]">
          Positions ouvertes <span className="text-[#6B7280]">({positions.length})</span>
        </p>
        <span className="text-[9.5px] text-[#6B7280]">P&amp;L en direct</span>
      </div>

      {loading ? (
        <div className="px-3 py-8 text-center text-[11px] text-[#6B7280]">Chargement des positions…</div>
      ) : positions.length === 0 ? (
        <div className="px-3 py-10 text-center">
          <p className="text-[12px] text-[#9CA3AF]">Aucune position ouverte</p>
          <p className="mt-1 text-[10.5px] text-[#6B7280]">Choisissez un instrument et passez votre premier ordre.</p>
        </div>
      ) : (
        <>
          <div className="hidden grid-cols-[1.2fr_0.7fr_0.6fr_0.9fr_0.9fr_0.9fr_auto] gap-2 border-b border-[#1F2937] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] md:grid">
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
            const current = prices[position.symbol] ?? position.entry_price;
            const pnl = positionPnl(position, current);
            const positive = pnl >= 0;
            return (
              <div
                key={position.id}
                className="grid grid-cols-2 items-center gap-2 border-b border-[#1F2937]/70 px-3 py-2.5 md:grid-cols-[1.2fr_0.7fr_0.6fr_0.9fr_0.9fr_0.9fr_auto]"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-semibold text-[#F9FAFB]">{position.symbol}</p>
                  <p className="truncate text-[9.5px] text-[#6B7280]">{instrument?.name}</p>
                </div>
                <span
                  className={`w-fit px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                    position.side === "buy" ? "bg-[#10B981]/15 text-[#10B981]" : "bg-[#EF4444]/15 text-[#EF4444]"
                  }`}
                >
                  {position.side}
                </span>
                <p className="tnum text-right text-[11px] text-[#D1D5DB] md:text-left">{position.lots.toFixed(2)}</p>
                <p className="tnum hidden text-right text-[11px] text-[#D1D5DB] md:block">
                  {formatPrice(position.entry_price, instrument?.digits ?? 2)}
                </p>
                <p className="tnum hidden text-right text-[11px] text-[#F9FAFB] md:block">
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
                  className="col-span-2 justify-self-end border border-[#1F2937] px-2.5 py-1 text-[10px] font-semibold text-[#9CA3AF] transition-colors hover:border-[#EF4444]/50 hover:text-[#EF4444] disabled:opacity-40 md:col-span-1"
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