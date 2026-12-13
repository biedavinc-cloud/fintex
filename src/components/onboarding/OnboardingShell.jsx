import { Check, Clock, ShieldCheck } from "lucide-react";
import FintexLogo from "@/components/brand/FintexLogo";
import { useAreaTheme } from "@/lib/ThemeContext";

export const ONBOARDING_STEPS = [
  { key: "profile", label: "Profil", hint: "Identité & résidence" },
  { key: "kyc", label: "Vérification", hint: "Requise avant un retrait" },
  { key: "questionnaire", label: "Adéquation", hint: "Profil de risque" },
  { key: "deposit", label: "Dépôt", hint: "Optionnel · requis pour trader" },
];

function Brand() {
  return <FintexLogo dark="app" size={34} to="/tableau-bord" />;
}

export default function OnboardingShell({ step, completed, pending = {}, onSelect, children }) {
  useAreaTheme("dark");
  const currentIndex = ONBOARDING_STEPS.findIndex((item) => item.key === step);

  return (
    <div className="min-h-screen bg-ui-bg text-ui-strong">
      <div className="mx-auto grid min-h-screen max-w-[1180px] lg:grid-cols-[300px_1fr]">
        <aside className="border-b border-ui-line bg-ui-inset px-5 py-5 lg:border-b-0 lg:border-r lg:py-8">
          <Brand />
          <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-ui-faint">Ouverture de compte</p>

          {/* Mobile: compact 4-step strip; desktop: the full list. */}
          <ol className="mt-4 grid grid-cols-4 gap-1 lg:mt-7 lg:block lg:space-y-1">
            {ONBOARDING_STEPS.map((item, index) => {
              const waiting = Boolean(completed[item.key] && pending[item.key]);
              const done = completed[item.key] && !waiting;
              const active = item.key === step;
              const reachable = active || done || waiting;
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    disabled={!reachable}
                    onClick={() => reachable && onSelect(item.key)}
                    className={`flex w-full flex-col items-center gap-1 px-1 py-2 text-center transition-colors lg:flex-row lg:gap-3 lg:px-2.5 lg:py-2.5 lg:text-left ${
                      active ? "bg-ui-raised shadow-[inset_2px_0_0_#10B981]" : ""
                    } ${reachable ? "cursor-pointer" : "cursor-default opacity-60"}`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] font-bold ${
                        done
                          ? "border-[#10B981] bg-[#10B981] text-[#06241A]"
                          : waiting
                            ? "border-[#F59E0B] text-[#F59E0B]"
                            : active
                            ? "border-[#10B981] text-[#10B981]"
                            : "border-ui-line2 text-ui-subtle"
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : waiting ? <Clock className="h-3 w-3" /> : index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-[10px] font-semibold lg:text-[12px] ${active ? "text-ui-strong" : "text-ui-muted"}`}>
                        {item.label}
                      </span>
                      <span className={`hidden text-[9.5px] uppercase tracking-[0.12em] lg:block ${waiting ? "text-[#F59E0B]" : "text-ui-faint"}`}>
                        {waiting ? (item.key === "kyc" ? "En revue par le desk" : "Dépôt en cours") : item.hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="mt-8 hidden border border-ui-line bg-ui-panel p-3 lg:block">
            <p className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#10B981]">
              <ShieldCheck className="h-3 w-3" /> Environnement sécurisé
            </p>
            <p className="mt-1.5 text-[10px] leading-relaxed text-ui-subtle">
              Vos documents sont chiffrés et conservés de façon privée. La vérification est effectuée par le desk
              conformité de Fintex Capital.
            </p>
          </div>

          <div className="mt-6 hidden lg:block">
            <p className="text-[9px] uppercase tracking-[0.16em] text-ui-faint">Étape {Math.max(currentIndex + 1, 1)} sur 4</p>
            <div className="mt-1.5 flex gap-1">
              {ONBOARDING_STEPS.map((item, index) => (
                <span
                  key={item.key}
                  className={`h-[3px] flex-1 ${index <= currentIndex ? "bg-[#10B981]" : "bg-ui-line"}`}
                />
              ))}
            </div>
          </div>
        </aside>

        <main className="px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}