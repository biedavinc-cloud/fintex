import { formatPrice, getInstrument } from "@/lib/instruments";
import { Badge, GhostButton } from "@/components/app/ui";

export default function PendingOrdersPanel({ orders = [], prices = {}, onCancel, busyId }) {
  return (
    <div className="border border-[#1F2937] bg-[#111827]">
      <div className="flex items-center justify-between border-b border-[#1F2937] px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9CA3AF]">
          Ordres en attente <span className="text-[#6B7280]">({orders.length})</span>
        </p>
        <span className="text-[9.5px] text-[#6B7280]">Déclenchement auto</span>
      </div>

      {orders.length === 0 ? (
        <div className="px-3 py-7 text-center">
          <p className="text-[11.5px] text-[#9CA3AF]">Aucun ordre en attente</p>
          <p className="mt-1 text-[10px] text-[#6B7280]">
            Choisissez « Limite » ou « Stop » dans le ticket pour placer un ordre différé.
          </p>
        </div>
      ) : (
        orders.map((order) => {
          const instrument = getInstrument(order.symbol);
          const digits = instrument?.digits ?? 2;
          const current = prices[order.symbol] ?? order.trigger_price;
          const distance = ((current - order.trigger_price) / order.trigger_price) * 100;
          return (
            <div
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-3 py-2.5 last:border-0"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{order.symbol}</p>
                  <Badge tone={order.side === "buy" ? "up" : "down"}>{order.side === "buy" ? "Achat" : "Vente"}</Badge>
                  <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#60A5FA]">
                    {order.order_type === "limit" ? "Limite" : "Stop"}
                  </span>
                </div>
                <p className="tnum mt-0.5 text-[10px] text-[#6B7280]">
                  {order.lots} lot(s) · déclenchement {formatPrice(order.trigger_price, digits)} · écart{" "}
                  <span className={Math.abs(distance) < 0.2 ? "text-[#F59E0B]" : "text-[#9CA3AF]"}>
                    {distance >= 0 ? "+" : "−"}
                    {Math.abs(distance).toFixed(2)}%
                  </span>
                </p>
              </div>
              <GhostButton className="px-2 py-1 text-[9px]" disabled={busyId === order.id} onClick={() => onCancel(order)}>
                {busyId === order.id ? "…" : "Annuler"}
              </GhostButton>
            </div>
          );
        })
      )}
    </div>
  );
}