import { t } from "@/i18n/core";
import { LEVERAGE_LABEL, TIERS, eurusdSpread } from "@/lib/tiers";
import { commissionPerLot } from "@/lib/pricing";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTradingState } from "@/hooks/useTradingState";
import { useOnboarding } from "@/hooks/useOnboarding";
import { formatMoney, requiredMargin } from "@/lib/instruments";
import { formatDate } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/gestion-compte")({
  head: () => ({ meta: [{ title: t("Gestion du compte · Fintex Capital") }] }),
  component: AccountManagementPage,
});

const KYC = {
  not_started: { tone: "neutral", label: "Non soumis" },
  pending: { tone: "warn", label: "En vérification" },
  approved: { tone: "up", label: "Validé" },
  rejected: { tone: "down", label: "Refusé" },
};

const TIER_BENEFITS = Object.fromEntries(
  TIERS.map((tier) => [
    tier.name,
    [`Spread dès ${eurusdSpread(tier.key).toFixed(1).replace(".", ",")} pip`, commissionPerLot(tier.key) > 0 ? `Commission $${commissionPerLot(tier.key).toFixed(2)} / lot` : "Aucune commission", `Levier ${LEVERAGE_LABEL}`, ...tier.perks.slice(0, 1)],
  ])
);

function AccountManagementPage() {
  const { account, open, closed, loading } = useTradingState();
  const { state: onboarding } = useOnboarding();

  const balance = account?.balance ?? 0;
  const tier = account?.tier ?? "Prime";
  const profile = onboarding?.profile;
  const kyc = KYC[profile?.kyc_status] ?? KYC.not_started;
  const usedMargin = open.reduce((sum, position) => sum + requiredMargin(position.symbol, position.lots, position.entry_price), 0);
  const realized = closed.reduce((sum, position) => sum + (position.pnl ?? 0), 0);

  return (
    <AppShell tier={tier}>
      <PageHeader
        eyebrow="Compte"
        title="Gestion du compte"
        subtitle="Solde, levier, statut de vérification et caractéristiques de votre compte de négociation."
        actions={
          <Link to="/gestion-fonds" className="bg-[#10B981] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#06241A]">
            Déposer
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Solde disponible" value={`$${formatMoney(balance)}`} hint="USD" />
        <StatCard label="Marge utilisée" value={`$${formatMoney(usedMargin)}`} hint={`${open.length} position(s)`} />
        <StatCard label="Levier du compte" value={`1:${account?.leverage ?? 400}`} hint={`Palier ${tier}`} />
        <StatCard
          label="Résultat réalisé"
          value={`${realized >= 0 ? "+" : "−"}$${formatMoney(Math.abs(realized))}`}
          tone={realized >= 0 ? "up" : "down"}
          hint={`${closed.length} trade(s) clôturé(s)`}
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Informations du compte" subtitle="État du dossier">
          <div className="space-y-2">
            {[
              ["Numéro de compte", account?.id ? `FTX-${account.id.slice(0, 8).toUpperCase()}` : "—"],
              ["Titulaire", profile?.full_name || "—"],
              ["Pays de résidence", profile?.country || "—"],
              ["Palier tarifaire", tier],
              ["Devise de tenue", account?.currency ?? "USD"],
              ["Levier maximum", `1:${account?.leverage ?? 400}`],
              ["Ouvert le", account?.created_date ? formatDate(account.created_date) : "—"],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between border-b border-[#1F2937]/60 pb-1.5 last:border-0 last:pb-0">
                <span className="text-[10.5px] text-[#6B7280]">{label}</span>
                <span className="text-[11.5px] font-medium text-[#F9FAFB]">{loading ? "…" : value}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Statut réglementaire" subtitle="Conformité et activation">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#9CA3AF]">Vérification d'identité</span>
              <Badge tone={kyc.tone}>{kyc.label}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#9CA3AF]">Questionnaire d'adéquation</span>
              <Badge tone={profile?.questionnaire_completed ? "up" : "neutral"}>
                {profile?.questionnaire_completed ? "Complété" : "À compléter"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#9CA3AF]">Statut du compte</span>
              <Badge tone={profile?.account_status === "active" ? "up" : "warn"}>
                {profile?.account_status === "active" ? "Actif" : profile?.account_status ?? "Actif"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#9CA3AF]">Retraits autorisés</span>
              <Badge tone={profile?.kyc_status === "approved" ? "up" : "warn"}>
                {profile?.kyc_status === "approved" ? "Oui" : "Après KYC"}
              </Badge>
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              <Link to="/verification-kyc" className="border border-[#1F2937] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB]">
                Vérification KYC
              </Link>
              <Link to="/parametres-trading" className="border border-[#1F2937] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB]">
                Paramètres
              </Link>
              <Link to="/centre-securite" className="border border-[#1F2937] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB]">
                Sécurité
              </Link>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title={`Palier ${tier}`} subtitle="Votre structure de coûts actuelle" bodyClassName="">
          <div className="grid gap-2 px-4 py-3 sm:grid-cols-3">
            {(TIER_BENEFITS[tier] ?? TIER_BENEFITS.Prime).map((benefit) => (
              <div key={benefit} className="border border-[#1F2937] bg-[#0B111C] px-3 py-2">
                <p className="text-[11px] text-[#D1D5DB]">{benefit}</p>
              </div>
            ))}
          </div>
          <div className="border-t border-[#1F2937] px-4 py-2.5">
            <p className="text-[10px] text-[#6B7280]">
              Pour passer au niveau supérieur, choisissez-le lors d'un{" "}
              <Link to="/gestion-fonds" className="text-[#10B981] hover:underline">
                dépôt
              </Link>{" "}
              (il s'active dès que le dépôt minimum est crédité) ou contactez le desk. Le changement conserve votre numéro de compte.
            </p>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}