import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useMarketQuotes } from "@/hooks/useLivePrices";
import { formatMoney, formatPrice, requiredMargin } from "@/lib/instruments";
import { bidAsk, commissionPerLot, deviationPips, formatSpread, spreadPrice, swapPerLotPerNight } from "@/lib/pricing";

const QUICK = [0.01, 0.1, 0.5, 1];
const TYPES = [
  { id: "market", label: "Marché" },
  { id: "limit", label: "Limite" },
  { id: "stop", label: "Stop" },
];

export default function OrderTicket({ instrument, price, side, onSideChange, onSubmit, busy, freeMargin, tier = "prime", swapFree = false }) {
  const [lots, setLots] = useState(0.1);
  const [orderType, setOrderType] = useState("market");
  const [trigger, setTrigger] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  // Slippage tolerance (pips / points) for market orders; empty = the desk's standard value.
  const [deviation, setDeviation] = useState("");

  const { quotes } = useMarketQuotes();
  const quote = quotes[instrument.symbol];
  // Instant orders need a live, open market; pending orders can be placed at any time.
  const delayed = Boolean(quote?.delayed);
  const marketBlocked = delayed || (orderType === "market" && !quote?.tradable);
  const { bid, ask } = price ? bidAsk(instrument.symbol, price, tier) : { bid: null, ask: null };
  const triggerPrice = Number(trigger) || price;
  const margin = requiredMargin(instrument.symbol, lots, orderType === "market" ? price : triggerPrice);
  const tooBig = margin > freeMargin;
  const execPrice = orderType === "market" ? price : triggerPrice;
  // Costs shown before the order: spread (applied in the price), commission (per side) and one night of swap.
  const spreadCost = execPrice ? (spreadPrice(instrument.symbol, tier, execPrice) / instrument.pipSize) * instrument.pipValue * lots : 0;
  const commission = commissionPerLot(tier) * lots;
  const swapNight = execPrice && !swapFree ? swapPerLotPerNight(instrument.symbol, side, execPrice) * lots : 0;

  const setVolume = (value) => {
    const next = Math.min(50, Math.max(0.01, Math.round(value * 100) / 100));
    setLots(next);
  };

  const tolerance = deviationPips(instrument.symbol, price);
  const chosenDeviation = deviation === "" ? null : Math.min(Math.max(0, Number(deviation) || 0), tolerance.max);

  const submit = () =>
    onSubmit(side, lots, {
      orderType,
      deviation: orderType === "market" ? chosenDeviation : undefined,
      triggerPrice,
      stopLoss: stopLoss ? Number(stopLoss) : undefined,
      takeProfit: takeProfit ? Number(takeProfit) : undefined,
    });

  const inputClass =
    "tnum w-full border border-ui-line bg-ui-inset px-2 py-1.5 text-[12px] text-ui-strong placeholder:text-ui-faint focus:border-[#10B981]/60 focus:outline-none";

  return (
    <div className="border border-ui-line bg-ui-panel">
      <div className="border-b border-ui-line px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ui-muted">Ticket d'ordre</p>
      </div>

      <div className="grid grid-cols-2 gap-px bg-ui-line">
        <button
          type="button"
          onClick={() => onSideChange("buy")}
          className={`px-3 py-3 text-left transition-colors ${
            side === "buy" ? "bg-[#10B981] text-[#06241A]" : "bg-ui-inset text-ui-muted hover:text-ui-strong"
          }`}
        >
          <span className="block text-[10px] font-bold uppercase tracking-[0.16em]">Achat</span>
          <span className="tnum mt-0.5 block text-[15px] font-semibold">{formatPrice(ask, instrument.digits)}</span>
        </button>
        <button
          type="button"
          onClick={() => onSideChange("sell")}
          className={`px-3 py-3 text-right transition-colors ${
            side === "sell" ? "bg-[#EF4444] text-[#2A0808]" : "bg-ui-inset text-ui-muted hover:text-ui-strong"
          }`}
        >
          <span className="block text-[10px] font-bold uppercase tracking-[0.16em]">Vente</span>
          <span className="tnum mt-0.5 block text-[15px] font-semibold">{formatPrice(bid, instrument.digits)}</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-px bg-ui-line">
        {TYPES.map((type) => (
          <button
            key={type.id}
            type="button"
            onClick={() => setOrderType(type.id)}
            className={`py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] transition-colors ${
              orderType === type.id
                ? "bg-ui-raised text-ui-strong shadow-[inset_0_-2px_0_#10B981]"
                : "bg-ui-inset text-ui-subtle hover:text-ui-strong"
            }`}
          >
            {type.label}
          </button>
        ))}
      </div>

      <div className="space-y-4 p-3">
        <div>
          <div className="flex items-center justify-between">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-ui-subtle">Volume · lots</p>
            <p className="text-[9.5px] text-ui-subtle">Max 50</p>
          </div>
          <div className="mt-2 flex items-stretch border border-ui-line">
            <button
              type="button"
              onClick={() => setVolume(lots - 0.01)}
              className="grid w-9 place-items-center text-ui-muted transition-colors hover:bg-ui-raised hover:text-ui-strong"
              aria-label="Diminuer le volume"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="50"
              value={lots}
              onChange={(event) => setVolume(Number(event.target.value) || 0.01)}
              className="tnum w-full bg-transparent py-2 text-center text-[15px] font-semibold text-ui-strong focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setVolume(lots + 0.01)}
              className="grid w-9 place-items-center text-ui-muted transition-colors hover:bg-ui-raised hover:text-ui-strong"
              aria-label="Augmenter le volume"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1">
            {QUICK.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setVolume(value)}
                className={`border py-1 text-[10.5px] font-semibold transition-colors ${
                  lots === value
                    ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]"
                    : "border-ui-line text-ui-muted hover:text-ui-strong"
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        {orderType !== "market" && (
          <div className="space-y-1.5 border-t border-ui-line pt-3">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-ui-subtle">
              Prix de déclenchement
            </p>
            <input
              type="number"
              step="0.00001"
              value={trigger}
              onChange={(event) => setTrigger(event.target.value)}
              placeholder={formatPrice(price, instrument.digits)}
              className={inputClass}
            />
            <p className="text-[9px] leading-relaxed text-ui-subtle">
              {orderType === "limit"
                ? `Exécution si le prix ${side === "buy" ? "descend jusqu'à" : "monte jusqu'à"} ce niveau.`
                : `Exécution si le prix ${side === "buy" ? "casse au-dessus de" : "casse sous"} ce niveau.`}
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 border-t border-ui-line pt-3">
          <label className="block">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">Stop-loss</span>
            <input
              type="number"
              step="0.00001"
              value={stopLoss}
              onChange={(event) => setStopLoss(event.target.value)}
              placeholder="—"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">Take-profit</span>
            <input
              type="number"
              step="0.00001"
              value={takeProfit}
              onChange={(event) => setTakeProfit(event.target.value)}
              placeholder="—"
              className={inputClass}
            />
          </label>
        </div>

        {orderType === "market" && (
          <label className="flex items-center justify-between gap-2 border-t border-ui-line pt-3">
            <span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">Slippage max</span>
              <span className="block text-[9px] text-ui-faint">{`Standard ${tolerance.standard} · max ${tolerance.max} pip(s)`}</span>
            </span>
            <input
              type="number"
              min="0"
              max={tolerance.max}
              step="1"
              value={deviation}
              onChange={(event) => setDeviation(event.target.value)}
              placeholder={String(tolerance.standard)}
              className={`${inputClass} w-[84px] text-right`}
            />
          </label>
        )}

        <div className="space-y-1.5 border-t border-ui-line pt-3">
          {[
            { label: "Spread", value: `${formatSpread(instrument.symbol, tier, execPrice)} · $${formatMoney(spreadCost)}` },
            ...(commission > 0 ? [{ label: "Commission (par côté)", value: `$${formatMoney(commission)}` }] : []),
            {
              label: "Swap / nuit",
              value: swapFree ? "Sans swap" : `${swapNight > 0 ? "−" : swapNight < 0 ? "+" : ""}$${formatMoney(Math.abs(swapNight))}`,
            },
            { label: "Valeur du pip / lot", value: `$${formatMoney(instrument.pipValue)}` },
            { label: "Marge requise", value: `$${formatMoney(margin)}` },
            { label: "Levier", value: `1:${Math.round(1 / instrument.marginRate)}` },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between">
              <span className="text-[10.5px] text-ui-subtle">{row.label}</span>
              <span className="tnum text-[10.5px] font-medium text-ui-body">{row.value}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={busy || tooBig || marketBlocked}
          onClick={submit}
          className={`w-full py-2.5 text-[11.5px] font-bold uppercase tracking-[0.14em] transition-opacity disabled:cursor-not-allowed disabled:opacity-40 ${
            side === "buy" ? "bg-[#10B981] text-[#06241A]" : "bg-[#EF4444] text-[#2A0808]"
          }`}
        >
          {busy
            ? "Envoi…"
            : marketBlocked
              ? delayed
                ? "Cotation différée · non négociable"
                : quote && !quote.market_open
                ? "Marché fermé"
                : quote ? "Mise à jour de la cotation…" : "Chargement de la cotation…"
              : orderType === "market"
              ? `${side === "buy" ? "Acheter" : "Vendre"} au marché`
              : `Placer l'ordre ${orderType === "limit" ? "limite" : "stop"}`}
        </button>
        {tooBig && (
          <p className="text-center text-[10px] text-[#EF4444]">
            {Number(freeMargin ?? 0) <= 0 ? "Déposez des fonds pour passer un ordre" : "Marge libre insuffisante pour ce volume"}
          </p>
        )}
        {delayed && (
          <p className="text-center text-[10px] text-[#F59E0B]">
            Ce marché n'est disponible qu'en cotation différée (~10 min) : il sera négociable dès que le flux temps réel est activé par le desk.
          </p>
        )}
        {!delayed && marketBlocked && quote && !quote.market_open && (
          <p className="text-center text-[10px] text-[#F59E0B]">
            Ce marché est fermé : passez un ordre limite ou stop, il sera exécuté à la réouverture.
          </p>
        )}
        <p className="text-center text-[9.5px] leading-relaxed text-ui-subtle">
          Les ordres en attente sont exécutés automatiquement dès que le prix atteint le niveau indiqué.
        </p>
      </div>
    </div>
  );
}