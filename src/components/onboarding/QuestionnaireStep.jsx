import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { submitQuestionnaire } from "@/lib/onboarding-fns";
import { QUESTIONS } from "@/lib/questionnaire";
import { PrimaryButton } from "@/components/app/ui";

export default function QuestionnaireStep({ state, onDone, onDeposit }) {
  const funded = Boolean(state.credited);
  const [answers, setAnswers] = useState(() => {
    try {
      const stored = JSON.parse(state.profile?.questionnaire_answers || "null");
      return Array.isArray(stored) && stored.length === QUESTIONS.length ? stored : Array(QUESTIONS.length).fill(null);
    } catch (error) {
      return Array(QUESTIONS.length).fill(null);
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const complete = answers.every((value) => value !== null);

  const submit = async () => {
    setError("");
    if (!complete) {
      setError("Répondez à toutes les questions.");
      return;
    }
    setBusy(true);
    try {
      const updated = await submitQuestionnaire({ data: { answers } });
      setResult(updated);
      toast.success("Questionnaire validé");
      await onDone();
    } catch (err) {
      setError(err?.message || "Envoi impossible");
    } finally {
      setBusy(false);
    }
  };

  if (result || state.profile?.questionnaire_completed) {
    const score = result?.questionnaire_score ?? state.profile?.questionnaire_score ?? 0;
    const risk = result?.risk_tolerance ?? state.profile?.risk_tolerance ?? "Modéré";
    return (
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">Étape 3 · Adéquation</p>
        <h1 className="mt-2 font-display text-[26px] font-bold leading-tight text-[#F9FAFB]">Questionnaire complété</h1>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#6B7280]">Score</p>
            <p className="tnum mt-1 text-[20px] font-semibold text-[#F9FAFB]">{score} / 18</p>
          </div>
          <div className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#6B7280]">Profil de risque</p>
            <p className="mt-1 text-[20px] font-semibold text-[#10B981]">{risk}</p>
          </div>
          <div className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#6B7280]">Statut</p>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-[#F9FAFB]">
              <ShieldCheck className={`h-3.5 w-3.5 ${funded ? "text-[#10B981]" : "text-[#F59E0B]"}`} />{" "}
              {funded ? "Trading activé" : "Dépôt requis pour trader"}
            </p>
          </div>
        </div>
        <p className="mt-4 max-w-[560px] text-[11.5px] leading-relaxed text-[#9CA3AF]">
          Votre compte est prêt. Les CFD sont des produits à effet de levier : vous pouvez perdre plus que votre
          investissement initial. Dimensionnez chaque position en conséquence.
        </p>
        {funded ? (
          <Link
            to="/terminal"
            className="mt-5 inline-flex items-center gap-2 bg-[#10B981] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
          >
            Accéder au terminal <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDeposit}
              className="inline-flex items-center gap-2 bg-[#10B981] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
            >
              Effectuer un dépôt <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <Link
              to="/tableau-bord"
              className="border border-[#1F2937] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB]"
            >
              Plus tard
            </Link>
            <p className="w-full text-[10px] text-[#6B7280]">Votre dossier est complet : un dépôt crédité suffit pour passer vos premiers ordres.</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">Étape 3 · Adéquation</p>
      <h1 className="mt-2 font-display text-[26px] font-bold leading-tight text-[#F9FAFB]">Questionnaire d'adéquation</h1>
      <p className="mt-2 max-w-[600px] text-[12px] leading-relaxed text-[#9CA3AF]">
        Obligatoire avant le premier ordre. Vos réponses déterminent votre profil de risque et l'avertissement affiché
        sur la plateforme.
      </p>

      <div className="mt-5 space-y-3">
        {QUESTIONS.map((question, questionIndex) => (
          <div key={question.id} className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <p className="text-[11.5px] font-semibold text-[#F9FAFB]">
              {questionIndex + 1}. {question.label}
            </p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {question.options.map((option, optionIndex) => {
                const selected = answers[questionIndex] === optionIndex;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => prev.map((value, index) => (index === questionIndex ? optionIndex : value)))
                    }
                    className={`border px-3 py-2 text-left text-[11px] transition-colors ${
                      selected
                        ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#F9FAFB]"
                        : "border-[#1F2937] text-[#9CA3AF] hover:border-[#374151] hover:text-[#F9FAFB]"
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="mt-3 text-[11px] text-[#EF4444]">{error}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <PrimaryButton type="button" onClick={submit} disabled={busy || !complete} className="inline-flex items-center gap-2">
          {busy ? "Validation…" : "Valider le questionnaire"}
          {!busy && <ArrowRight className="h-3.5 w-3.5" />}
        </PrimaryButton>
        <p className="text-[10px] text-[#6B7280]">
          {answers.filter((value) => value !== null).length}/{QUESTIONS.length} réponses
        </p>
      </div>
    </div>
  );
}