import { t } from "@/i18n/core";
import { useState } from "react";
import { LEVERAGE_LABEL, TIERS as TIER_DEFS } from "@/lib/tiers";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ASSET_CLASSES, INSTRUMENTS } from "@/lib/instruments";
import { MIN_DEPOSIT, MIN_WITHDRAWAL } from "@/lib/psp";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { commissionPerLot, getPricing, spreadPips, swapRate } from "@/lib/pricing";
import { useLivePrices } from "@/hooks/useLivePrices";

export const Route = createFileRoute("/_authed/tableau-frais")({
  head: () => ({ meta: [{ title: t("Tarifs & spreads · Fintex Capital") }] }),
  component: FeesPage,
});

// Same tiers as the landing page and the deposit form (lib/tiers.js); spreads, commission and swaps come from
// the pricing set in the back-office (lib/pricing.js), exactly as applied to orders.
const tierRows = () =>
  TIER_DEFS.map((tier) => ({
    key: tier.key,
    label: tier.name,
    commission: commissionPerLot(tier.key) > 0 ? `$${commissionPerLot(tier.key).toFixed(2)} / lot / côté` : "$0",
    min: `$${tier.minDeposit.toLocaleString("en-US")}`,
    leverage: LEVERAGE_LABEL,
  }));
const ALL = INSTRUMENTS.map((instrument) => instrument.symbol);

const OTHER_FEES = [
  ["Dépôt", "Gratuit", "Aucun frais, quel que soit le moyen de paiement."],
  ["Retrait", "Gratuit", `Minimum ${MIN_WITHDRAWAL} USD · traitement sous 24 h ouvrées.`],
  ["Inactivité", "Gratuit", "Aucun frais appliqué en l'absence de négociation."],
  ["Conversion de devise", "Gratuit", "Dépôt PayUnit réglé en XAF au taux du jour, sans frais Fintex : le montant en USD est crédité intégralement."],
  ["Financement overnight (swap)", "Variable", "Prélevé chaque nuit au rollover de 22:00 UTC selon l'instrument et le sens de la position (voir le tableau). Triple swap une nuit par semaine, crypto tous les jours."],
  ["Compte sans swap (islamique)", "Sur demande", "Aucun swap prélevé : demandez l'activation au support, sur tous les types de compte."],
];

function FeesPage() {
  const [assetClass, setAssetClass] = useState("Forex");
  const rows = INSTRUMENTS.filter((instrument) => instrument.assetClass === assetClass);
  const prices = useLivePrices(ALL);
  const TIERS = tierRows();
  const minPct = getPricing().min_spread_margin_pct;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Transparence"
        title="Tableau des frais"
        subtitle="Spreads, commissions et coûts annexes par palier de compte et par classe d'actifs. Aucun frais caché."
        actions={
          <Link to="/accounts" className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB]">
            Comparer les comptes
          </Link>
        }
      />

      <div className="grid gap-3 md:grid-cols-3">
        {TIERS.map((tier) => (
          <div key={tier.key} className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <div className="flex items-center justify-between">
              <p className="font-display text-[14px] font-bold text-[#F9FAFB]">{tier.label}</p>
              <span className="text-[9.5px] uppercase tracking-[0.12em] text-[#6B7280]">sans abonnement</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <p className="text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">Commission</p>
                <p className="tnum text-[12px] font-semibold text-[#F9FAFB]">{tier.commission}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">Dépôt min.</p>
                <p className="tnum text-[12px] font-semibold text-[#F9FAFB]">{tier.min}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">Levier max.</p>
                <p className="tnum text-[12px] font-semibold text-[#F9FAFB]">{tier.leverage}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">Spread EUR/USD</p>
                <p className="tnum text-[12px] font-semibold text-[#F9FAFB]">{spreadPips("EUR/USD", tier.key, prices["EUR/USD"])} pips</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <Panel
          title="Spreads et swaps"
          subtitle={
            minPct > 0
              ? `Spreads en pips / points au prix actuel · le coût du spread vaut au moins ${minPct} % de la marge du trade`
              : "Spreads en pips / points au prix actuel"
          }
          bodyClassName="p-0"
        >
          <div className="flex flex-wrap gap-1 border-b border-[#1F2937] px-4 py-2.5">
            {ASSET_CLASSES.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setAssetClass(name)}
                className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                  assetClass === name
                    ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                    : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                }`}
              >
                {name}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
                  <th className="px-4 py-2 font-semibold">Instrument</th>
                  <th className="px-4 py-2 font-semibold">Prime</th>
                  <th className="px-4 py-2 font-semibold">Pro</th>
                  <th className="px-4 py-2 font-semibold">Elite</th>
                  <th className="px-4 py-2 font-semibold">Marge</th>
                  <th className="px-4 py-2 font-semibold">Swap long</th>
                  <th className="px-4 py-2 font-semibold">Swap short</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((instrument) => (
                  <tr key={instrument.symbol} className="border-t border-[#1F2937]/70 text-[11.5px]">
                    <td className="px-4 py-2">
                      <span className="font-semibold text-[#F9FAFB]">{instrument.symbol}</span>
                      <span className="ml-2 text-[10px] text-[#6B7280]">{instrument.name}</span>
                    </td>
                    <td className="tnum px-4 py-2 text-[#D1D5DB]">{spreadPips(instrument.symbol, "prime", prices[instrument.symbol])}</td>
                    <td className="tnum px-4 py-2 text-[#D1D5DB]">{spreadPips(instrument.symbol, "pro", prices[instrument.symbol])}</td>
                    <td className="tnum px-4 py-2 text-[#10B981]">{spreadPips(instrument.symbol, "elite", prices[instrument.symbol])}</td>
                    <td className="tnum px-4 py-2 text-[#9CA3AF]">{(instrument.marginRate * 100).toLocaleString("en-US")} %</td>
                    <td className="tnum px-4 py-2 text-[#9CA3AF]">{swapRate(instrument.symbol, "buy")} %/an</td>
                    <td className="tnum px-4 py-2 text-[#9CA3AF]">{swapRate(instrument.symbol, "sell")} %/an</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Frais annexes" subtitle="Hors coût de marché" bodyClassName="">
          {OTHER_FEES.map(([label, value, detail]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
              <div>
                <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{label}</p>
                <p className="text-[10px] text-[#6B7280]">{detail}</p>
              </div>
              <span className="text-[11.5px] font-semibold text-[#10B981]">{value}</span>
            </div>
          ))}
        </Panel>
      </div>

      <p className="mt-3 text-[10px] leading-relaxed text-[#4B5563]">
        Les spreads affichés sont des moyennes observées sur des conditions de liquidité normales. Ils s'élargissent
        autour des annonces économiques majeures et à l'ouverture des sessions. Le coût de financement overnight dépend
        du différentiel de taux et de la taille de la position.
      </p>
    </AppShell>
  );
}