import { t } from "@/i18n/core";
import { useState } from "react";
import { LEVERAGE_LABEL, TIERS as TIER_DEFS } from "@/lib/tiers";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ASSET_CLASSES, INSTRUMENTS } from "@/lib/instruments";
import { MIN_DEPOSIT, MIN_WITHDRAWAL } from "@/lib/psp";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";

export const Route = createFileRoute("/_authed/tableau-frais")({
  head: () => ({ meta: [{ title: t("Tarifs & spreads · Fintex Capital") }] }),
  component: FeesPage,
});

// Same tiers as the landing page and the deposit form (lib/tiers.js): no commission, no subscription.
const TIERS = TIER_DEFS.map((tier) => ({
  key: tier.key,
  label: tier.name,
  commission: "$0",
  monthly: "$0",
  min: `$${tier.minDeposit.toLocaleString("en-US")}`,
  leverage: LEVERAGE_LABEL,
}));

const OTHER_FEES = [
  ["Dépôt", "Gratuit", "Aucun frais, quel que soit le moyen de paiement."],
  ["Retrait", "Gratuit", `Minimum ${MIN_WITHDRAWAL} USD · traitement sous 24 h ouvrées.`],
  ["Inactivité", "Gratuit", "Aucun frais appliqué en l'absence de négociation."],
  ["Conversion de devise", "Gratuit", "Dépôt PayUnit réglé en XAF au taux du jour, sans frais Fintex : le montant en USD est crédité intégralement."],
  ["Financement overnight", "Variable", "Débité ou crédité chaque soir selon la position et l'instrument."],
];

function FeesPage() {
  const [assetClass, setAssetClass] = useState("Forex");
  const rows = INSTRUMENTS.filter((instrument) => instrument.assetClass === assetClass);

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
                <p className="text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">Marge</p>
                <p className="tnum text-[12px] font-semibold text-[#F9FAFB]">{tier.key === "prime" ? "Élevée" : "Réduite"}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <Panel title="Spreads indicatifs" subtitle="En pips, conditions de marché normales" bodyClassName="p-0">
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
            <table className="w-full min-w-[520px] border-collapse text-left">
              <thead>
                <tr className="text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
                  <th className="px-4 py-2 font-semibold">Instrument</th>
                  <th className="px-4 py-2 font-semibold">Prime</th>
                  <th className="px-4 py-2 font-semibold">Pro</th>
                  <th className="px-4 py-2 font-semibold">Elite</th>
                  <th className="px-4 py-2 font-semibold">Marge</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((instrument) => (
                  <tr key={instrument.symbol} className="border-t border-[#1F2937]/70 text-[11.5px]">
                    <td className="px-4 py-2">
                      <span className="font-semibold text-[#F9FAFB]">{instrument.symbol}</span>
                      <span className="ml-2 text-[10px] text-[#6B7280]">{instrument.name}</span>
                    </td>
                    <td className="tnum px-4 py-2 text-[#D1D5DB]">{instrument.spreads.prime}</td>
                    <td className="tnum px-4 py-2 text-[#D1D5DB]">{instrument.spreads.pro}</td>
                    <td className="tnum px-4 py-2 text-[#10B981]">{instrument.spreads.elite}</td>
                    <td className="tnum px-4 py-2 text-[#9CA3AF]">{Math.round(instrument.marginRate * 100)} %</td>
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