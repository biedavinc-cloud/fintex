import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useOnboarding } from "@/hooks/useOnboarding";
import OnboardingShell, { ONBOARDING_STEPS } from "@/components/onboarding/OnboardingShell";
import ProfileStep from "@/components/onboarding/ProfileStep";
import KycStep from "@/components/onboarding/KycStep";
import DepositStep from "@/components/onboarding/DepositStep";
import QuestionnaireStep from "@/components/onboarding/QuestionnaireStep";

export const Route = createFileRoute("/_authed/onboarding")({
  head: () => ({ meta: [{ title: t("Ouverture de compte · Fintex Capital") }] }),
  component: OnboardingPage,
});

const ORDER = ONBOARDING_STEPS.map((item) => item.key);

function OnboardingPage() {
  const { state, loading, reload } = useOnboarding();
  const [step, setStep] = useState(null);

  useEffect(() => {
    if (!state || step) return;
    // ?step=deposit opens the deposit directly (e.g. a demo account switching to live).
    const asked = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("step") : null;
    const reachable = asked === "deposit" && state.profile?.questionnaire_completed;
    setStep(reachable ? "deposit" : ORDER.includes(state.nextStep) ? state.nextStep : "complete");
  }, [state, step]);

  if (loading || !state || !step) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#090D16]">
        <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
      </div>
    );
  }

  const completed = {
    profile: Boolean(state.profile?.full_name && state.profile?.country && state.profile?.phone && state.profile?.date_of_birth),
    kyc: state.profile?.kyc_status && state.profile.kyc_status !== "not_started",
    deposit: state.funded,
    questionnaire: Boolean(state.profile?.questionnaire_completed),
  };
  // Steps submitted but still waiting for the desk (shown as "pending", not as done).
  const pending = {
    kyc: state.profile?.kyc_status === "pending",
    deposit: state.funded && !state.credited,
  };

  const go = async (next) => {
    const fresh = await reload();
    const target = ORDER.includes(fresh.nextStep) ? fresh.nextStep : "complete";
    setStep(next === "auto" ? target : next);
  };

  const isDemo = state.account?.account_type === "demo";
  if (step === "complete") {
    return (
      <OnboardingShell step="deposit" completed={{ ...completed, questionnaire: true }} pending={pending} onSelect={setStep}>
        <div className="max-w-[620px]">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#10B981]/15">
            <CheckCircle2 className="h-5 w-5 text-[#10B981]" />
          </span>
          <h1 className="mt-4 font-display text-[28px] font-bold leading-tight text-[#F9FAFB]">
            {isDemo ? "Votre compte démo est actif" : "Votre compte est activé"}
          </h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[#9CA3AF]">
            {isDemo
              ? "Entraînez-vous avec le solde démo sur les marchés réels. Votre premier dépôt bascule le compte en réel : le solde et les positions démo sont alors remis à zéro."
              : "Profil, vérification, financement et questionnaire d'adéquation sont complétés. Vous pouvez désormais négocier sur les marchés depuis le terminal Fintex."}
          </p>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {[
              ["Titulaire", state.profile?.full_name || "—"],
              ["Pays", state.profile?.country || "—"],
              ["KYC", state.profile?.kyc_status === "approved" ? "Validé" : "En vérification"],
              [isDemo ? "Solde démo" : "Solde", `$${Number(state.account?.balance ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`],
            ].map(([label, value]) => (
              <div key={label} className="border border-[#1F2937] bg-[#111827] px-3.5 py-2.5">
                <p className="text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">{label}</p>
                <p className="mt-0.5 text-[12px] font-semibold text-[#F9FAFB]">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              to="/terminal"
              className="inline-flex items-center gap-2 bg-[#10B981] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
            >
              Ouvrir le terminal
            </Link>
            {isDemo ? (
              <button
                type="button"
                onClick={() => setStep("deposit")}
                className="border border-[#C8A96A]/50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C8A96A] hover:text-[#F9FAFB]"
              >
                Passer en compte réel
              </button>
            ) : (
              <Link
                to="/gestion-fonds"
                className="border border-[#1F2937] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Gérer mes fonds
              </Link>
            )}
          </div>
        </div>
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell step={step} completed={completed} pending={pending} onSelect={setStep}>
      {step === "profile" && <ProfileStep state={state} onSaved={() => go("kyc")} />}
      {step === "kyc" && <KycStep state={state} onSaved={() => go("kyc")} onNext={() => go("questionnaire")} />}
      {step === "questionnaire" && <QuestionnaireStep state={state} onDone={reload} onDeposit={() => setStep("deposit")} />}
      {step === "deposit" && <DepositStep state={state} onSaved={reload} onNext={() => go("auto")} />}
    </OnboardingShell>
  );
}