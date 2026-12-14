import { t } from "@/i18n/core";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Save, ShieldAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { PrimaryButton } from "@/components/app/ui";
import { ASSET_CLASSES, INSTRUMENTS, formatMoney } from "@/lib/instruments";
import { useMarketQuotes } from "@/hooks/useLivePrices";
import { adminGetPricing, adminSavePricing } from "@/lib/admin-fns";
import { getInstrument } from "@/lib/instruments";
import { EXECUTION_CLASSES, PRICING_TIERS, swapRate } from "@/lib/pricing";

export const Route = createFileRoute("/_authed/admin/tarification")({
  head: () => ({ meta: [{ title: t("Tarification · Back-office Fintex") }] }),
  component: PricingPage,
});

// Helpers on the form values (not yet saved), mirroring lib/pricing.js.
const notionalPerLot = (inst, price) => (Number(price) * inst.pipValue) / inst.pipSize;
const minimumSpreadPrice = (inst, mid, pct) => (pct / 100) * inst.marginRate * Number(mid);
const requiredMarginLabel = (inst) => `${(inst.marginRate * 100).toLocaleString("en-US")} % (1:${Math.round(1 / inst.marginRate)})`;
const swapRateDefault = (inst) => ({ long: swapRate(inst.symbol, "buy"), short: swapRate(inst.symbol, "sell") });

const DAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const TIER_LABEL = { prime: "Prime", pro: "Pro", elite: "Elite" };

// Editable copy of the pricing: every instrument gets explicit spreads and swaps so that the table is complete.
function toForm(pricing) {
  const spreads = {};
  const swaps = {};
  for (const inst of INSTRUMENTS) {
    spreads[inst.symbol] = { ...inst.spreads, ...(pricing.spreads?.[inst.symbol] ?? {}) };
    swaps[inst.symbol] = pricing.swaps?.[inst.symbol] ?? swapRateDefault(inst);
  }
  return {
    min_spread_margin_pct: pricing.min_spread_margin_pct,
    commission: { ...pricing.commission },
    spreads,
    swaps,
    triple_swap_day: pricing.triple_swap_day,
    execution: { ...pricing.execution, deviation_bp: { ...pricing.execution.deviation_bp } },
  };
}

// Example instrument per class, to show what the tolerance means in price.
const EXAMPLE = { Forex: "EUR/USD", Metals: "XAU/USD", Indices: "US500.c", Energies: "USOIL.c", Crypto: "BTC/USD", Stocks: "AAPL" };
const CLASS_LABEL = { Forex: "Forex", Metals: "Métaux", Indices: "Indices", Energies: "Énergies", Crypto: "Crypto", Stocks: "Actions" };

const num = (value) => (value === "" || value === null || value === undefined ? 0 : Number(value));

function PricingPage() {
  const { user } = Route.useRouteContext();
  const { quotes } = useMarketQuotes();
  const [form, setForm] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [assetClass, setAssetClass] = useState("Forex");

  useEffect(() => {
    adminGetPricing()
      .then((result) => {
        setForm(toForm(result.pricing));
        setCanEdit(result.canEdit);
      })
      .catch((err) => setError(err?.message || "Chargement impossible"));
  }, []);

  const rows = useMemo(() => INSTRUMENTS.filter((inst) => inst.assetClass === assetClass), [assetClass]);

  if (error || (user?.role !== "admin")) {
    return (
      <div className="mx-auto mt-10 max-w-[460px] border border-ui-line bg-ui-panel p-6 text-center">
        <ShieldAlert className="mx-auto h-6 w-6 text-[#C8A96A]" />
        <p className="mt-3 text-[12px] text-ui-body">{error || "Accès réservé aux administrateurs"}</p>
      </div>
    );
  }
  if (!form) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-ui-muted" />
      </div>
    );
  }

  const setSpread = (symbol, tier, value) =>
    setForm((prev) => ({ ...prev, spreads: { ...prev.spreads, [symbol]: { ...prev.spreads[symbol], [tier]: value } } }));
  const setSwap = (symbol, side, value) =>
    setForm((prev) => ({ ...prev, swaps: { ...prev.swaps, [symbol]: { ...prev.swaps[symbol], [side]: value } } }));

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        min_spread_margin_pct: num(form.min_spread_margin_pct),
        commission: Object.fromEntries(PRICING_TIERS.map((tier) => [tier, num(form.commission[tier])])),
        spreads: Object.fromEntries(
          Object.entries(form.spreads).map(([symbol, set]) => [symbol, Object.fromEntries(PRICING_TIERS.map((tier) => [tier, num(set[tier])]))])
        ),
        swaps: Object.fromEntries(Object.entries(form.swaps).map(([symbol, set]) => [symbol, { long: num(set.long), short: num(set.short) }])),
        triple_swap_day: num(form.triple_swap_day),
        execution: {
          deviation_bp: Object.fromEntries(EXECUTION_CLASSES.map((cls) => [cls, num(form.execution.deviation_bp[cls])])),
          client_max_factor: Math.max(1, num(form.execution.client_max_factor)),
          positive_slippage: Boolean(form.execution.positive_slippage),
          max_quote_age_s: Math.max(1, num(form.execution.max_quote_age_s)),
        },
      };
      const result = await adminSavePricing({ data: payload });
      setForm(toForm(result.pricing));
      toast.success("Tarification enregistrée : elle s'applique aux nouveaux prix et ordres immédiatement.");
    } catch (err) {
      toast.error(err?.message || "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const input =
    "tnum w-full border border-ui-line bg-ui-inset px-2 py-1 text-right text-[11.5px] text-ui-strong focus:border-[#C8A96A]/60 focus:outline-none disabled:opacity-60";
  const pct = num(form.min_spread_margin_pct);

  return (
    <div className="pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[22px] font-bold text-ui-strong">Tarification</h1>
          <p className="mt-1 max-w-[720px] text-[11.5px] leading-relaxed text-ui-muted">
            Spreads par instrument et type de compte, spread minimum, commission et swaps. Les changements s'appliquent
            immédiatement aux cotations affichées, aux nouveaux ordres et aux clôtures.
            {!canEdit && " Lecture seule : seul un super administrateur peut modifier la tarification."}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Spread minimum</p>
          <label className="mt-2 flex items-center gap-2">
            <input
              className={`${input} max-w-[90px]`}
              type="number"
              min="0"
              max="100"
              step="1"
              value={form.min_spread_margin_pct}
              disabled={!canEdit}
              onChange={(event) => setForm({ ...form, min_spread_margin_pct: event.target.value })}
            />
            <span className="text-[11.5px] text-ui-body">% de la marge du trade</span>
          </label>
          <p className="mt-2 text-[10.5px] leading-relaxed text-ui-subtle">
            Le coût du spread payé à l'ouverture est au moins égal à ce pourcentage du capital mobilisé (marge). Si le
            spread du tableau est plus faible, c'est ce minimum qui s'applique. 0 = désactivé.
          </p>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Commission (USD par lot et par côté)</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {PRICING_TIERS.map((tier) => (
              <label key={tier} className="block">
                <span className="text-[10px] text-ui-muted">{TIER_LABEL[tier]}</span>
                <input
                  className={input}
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.commission[tier]}
                  disabled={!canEdit}
                  onChange={(event) => setForm({ ...form, commission: { ...form.commission, [tier]: event.target.value } })}
                />
              </label>
            ))}
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-ui-subtle">
            Prélevée à l'ouverture et à la clôture. Exemple : 3 $ → 0,10 lot paie 0,30 $ à l'ouverture et 0,30 $ à la clôture.
          </p>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Swaps</p>
          <label className="mt-2 block">
            <span className="text-[10px] text-ui-muted">Jour du triple swap (marchés fermés le week-end)</span>
            <select
              className="mt-1 w-full border border-ui-line bg-ui-inset px-2 py-1 text-[11.5px] text-ui-strong"
              value={form.triple_swap_day}
              disabled={!canEdit}
              onChange={(event) => setForm({ ...form, triple_swap_day: Number(event.target.value) })}
            >
              {[1, 2, 3, 4, 5].map((day) => (
                <option key={day} value={day}>
                  {DAYS[day]}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-[10.5px] leading-relaxed text-ui-subtle">
            Taux annuels en % de la valeur de la position, prélevés chaque nuit au rollover de 22:00 UTC (crypto : tous les
            jours). Une valeur négative est versée au client.
          </p>
        </section>
      </div>

      <section className="mt-4 border border-ui-line bg-ui-panel px-4 py-3">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Exécution et slippage</p>
        <p className="mt-1 max-w-[820px] text-[10.5px] leading-relaxed text-ui-subtle">
          Écart maximal accepté entre le prix vu par le client et le prix d'exécution d'un ordre au marché, en points de base
          (0,01 % du prix). Au-delà, l'ordre est refusé avec le nouveau prix (requote) et rien n'est exécuté. Le client peut
          réduire cette tolérance ou l'élargir jusqu'au plafond.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {EXECUTION_CLASSES.map((cls) => {
            const inst = getInstrument(EXAMPLE[cls]);
            const bp = num(form.execution.deviation_bp[cls]);
            const pips = inst ? Math.max(1, Math.round((inst.price * bp) / 10000 / inst.pipSize)) : 0;
            return (
              <label key={cls} className="block">
                <span className="text-[10px] text-ui-muted">{t(CLASS_LABEL[cls])} (pb)</span>
                <input
                  className={input}
                  type="number"
                  min="0"
                  max="500"
                  step="0.5"
                  value={form.execution.deviation_bp[cls]}
                  disabled={!canEdit}
                  onChange={(event) =>
                    setForm({ ...form, execution: { ...form.execution, deviation_bp: { ...form.execution.deviation_bp, [cls]: event.target.value } } })
                  }
                />
                {inst && <span className="tnum mt-0.5 block text-[9.5px] text-ui-faint">{`≈ ${pips} pip(s) sur ${inst.symbol}`}</span>}
              </label>
            );
          })}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-[10px] text-ui-muted">Plafond client (× la tolérance standard)</span>
            <input
              className={input}
              type="number"
              min="1"
              max="20"
              step="0.5"
              value={form.execution.client_max_factor}
              disabled={!canEdit}
              onChange={(event) => setForm({ ...form, execution: { ...form.execution, client_max_factor: event.target.value } })}
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-ui-muted">Âge maximal d'une cotation exécutable (s)</span>
            <input
              className={input}
              type="number"
              min="1"
              max="60"
              step="1"
              value={form.execution.max_quote_age_s}
              disabled={!canEdit}
              onChange={(event) => setForm({ ...form, execution: { ...form.execution, max_quote_age_s: event.target.value } })}
            />
          </label>
          <label className="flex items-center gap-2 self-end pb-1 text-[11px] text-ui-body">
            <input
              type="checkbox"
              checked={Boolean(form.execution.positive_slippage)}
              disabled={!canEdit}
              onChange={(event) => setForm({ ...form, execution: { ...form.execution, positive_slippage: event.target.checked } })}
            />
            Reverser au client l'amélioration de prix (slippage positif)
          </label>
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-ui-subtle">
          Chaque position garde le prix demandé, le prix exécuté et le slippage (en pips). Une exécution peut être corrigée
          depuis la fiche client du back-office (ajustement de position).
        </p>
      </section>

      <div className="mt-4 flex flex-wrap gap-1">
        {ASSET_CLASSES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setAssetClass(item)}
            className={`border px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
              assetClass === item ? "border-[#C8A96A]/60 text-[#C8A96A]" : "border-ui-line text-ui-muted hover:text-ui-strong"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="mt-2 overflow-x-auto border border-ui-line bg-ui-panel">
        <table className="w-full min-w-[980px] text-[11px]">
          <thead>
            <tr className="border-b border-ui-line text-left text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
              <th className="px-3 py-2">Instrument</th>
              {PRICING_TIERS.map((tier) => (
                <th key={tier} className="px-2 py-2 text-right">
                  Spread {TIER_LABEL[tier]}
                </th>
              ))}
              <th className="px-2 py-2 text-right">Minimum ({pct} % marge)</th>
              <th className="px-2 py-2 text-right">Swap long %/an</th>
              <th className="px-2 py-2 text-right">Swap short %/an</th>
              <th className="px-3 py-2 text-right">Coût d'1 lot</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((inst) => {
              const mid = quotes[inst.symbol]?.mid ?? inst.price;
              const minPips = (minimumSpreadPrice(inst, mid, pct) / inst.pipSize).toFixed(1);
              const spread = form.spreads[inst.symbol];
              const swap = form.swaps[inst.symbol];
              const effective = Math.max(num(spread.prime), Number(minPips));
              const nightLong = (notionalPerLot(inst, mid) * num(swap.long)) / 100 / 360;
              return (
                <tr key={inst.symbol} className="border-b border-ui-line/60 last:border-0">
                  <td className="px-3 py-1.5">
                    <p className="font-semibold text-ui-strong">{inst.symbol}</p>
                    <p className="text-[9.5px] text-ui-subtle">
                      {inst.assetClass === "Forex" || inst.assetClass === "Metals" ? "pips" : "points"} · marge{" "}
                      {requiredMarginLabel(inst)}
                    </p>
                  </td>
                  {PRICING_TIERS.map((tier) => (
                    <td key={tier} className="px-2 py-1.5">
                      <input
                        className={input}
                        type="number"
                        min="0"
                        step="0.1"
                        value={spread[tier]}
                        disabled={!canEdit}
                        onChange={(event) => setSpread(inst.symbol, tier, event.target.value)}
                      />
                    </td>
                  ))}
                  <td className="tnum px-2 py-1.5 text-right text-[#C8A96A]">{minPips}</td>
                  <td className="px-2 py-1.5">
                    <input
                      className={input}
                      type="number"
                      step="0.1"
                      value={swap.long}
                      disabled={!canEdit}
                      onChange={(event) => setSwap(inst.symbol, "long", event.target.value)}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      className={input}
                      type="number"
                      step="0.1"
                      value={swap.short}
                      disabled={!canEdit}
                      onChange={(event) => setSwap(inst.symbol, "short", event.target.value)}
                    />
                  </td>
                  <td className="tnum px-3 py-1.5 text-right text-[10.5px] text-ui-muted">
                    spread ${formatMoney(effective * inst.pipValue)} · swap ${formatMoney(nightLong)}/nuit
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[10.5px] text-ui-subtle">
        Coût d'1 lot : spread Prime effectif (après minimum) et swap long d'une nuit, au prix actuel.
      </p>

      {canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ui-line bg-ui-inset/95 px-4 py-3 backdrop-blur lg:pl-[240px]">
          <div className="mx-auto flex max-w-[1200px] justify-end">
            <PrimaryButton onClick={save} disabled={busy} className="inline-flex items-center gap-2">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Enregistrer la tarification
            </PrimaryButton>
          </div>
        </div>
      )}
    </div>
  );
}
