import { Check } from "lucide-react";
import { PAYOUT_METHODS, TRON_ADDRESS, holderMatches, replaceOnPaste, stripInvisible } from "@/lib/payouts";
import { t } from "@/i18n/core";

const input =
  "w-full border bg-ui-inset px-3 py-2.5 text-[12.5px] text-ui-strong outline-none transition-colors placeholder:text-ui-faint focus:border-[#C8A96A]/60";

// Fields of the chosen payout method: where the client receives the withdrawal.
export default function PayoutDetailsForm({ method, values, onChange, kycName = "" }) {
  const spec = PAYOUT_METHODS[method];
  if (!spec) return null;
  const set = (key, value) => onChange({ ...values, [key]: value });

  return (
    <div className="space-y-2.5 border border-ui-line bg-ui-inset/60 p-3">
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#C8A96A]">{t("Où recevoir vos fonds")}</p>
      <p className="text-[10px] leading-relaxed text-ui-muted">{t(spec.help)}</p>
      {spec.fields.map((field) => {
        const value = values[field.key] ?? "";
        const compact = ["tron", "account", "swift"].includes(field.kind);
        const tronOk = field.kind === "tron" && TRON_ADDRESS.test(value);
        const confirmBad = field.confirmOf && value && value !== values[field.confirmOf];
        const border =
          field.kind === "tron" && value
            ? tronOk && !confirmBad
              ? "border-[#10B981]/60"
              : "border-[#EF4444]/60"
            : "border-ui-line";
        return (
          <label key={field.key} className="block">
            <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
              {t(field.label)}
            </span>
            {field.kind === "select" ? (
              <select value={value} onChange={(event) => set(field.key, event.target.value)} className={`${input} ${border}`}>
                <option value="">{t("Choisir")}</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={value}
                onChange={(event) => set(field.key, compact ? stripInvisible(event.target.value, { compact: true }) : event.target.value)}
                onPaste={replaceOnPaste((text) => set(field.key, text), {
                  compact,
                  valid: field.kind === "tron" ? (text) => TRON_ADDRESS.test(text) : undefined,
                })}
                placeholder={field.placeholder ? t(field.placeholder) : undefined}
                type={field.kind === "email" ? "email" : field.kind === "phone" ? "tel" : "text"}
                inputMode={field.kind === "phone" ? "tel" : field.kind === "email" ? "email" : "text"}
                autoComplete={field.kind === "email" ? "email" : field.kind === "phone" ? "tel" : field.kind === "name" ? "name" : "off"}
                autoCapitalize={compact || field.kind === "email" ? "off" : "words"}
                autoCorrect="off"
                spellCheck={false}
                className={`${input} ${border} ${compact ? "font-mono" : ""}`}
              />
            )}
            {field.kind === "tron" && value && (
              <span className={`mt-1 flex items-center gap-1 text-[9.5px] ${tronOk && !confirmBad ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                {tronOk && !confirmBad && <Check className="h-3 w-3" />}
                {confirmBad
                  ? t("Les deux adresses ne correspondent pas.")
                  : tronOk
                    ? t("Format TRC20 valide")
                    : `${t("Une adresse TRC20 commence par T et compte 34 caractères")} (${value.length})`}
              </span>
            )}
            {field.kind === "name" && value && kycName && !holderMatches(value, kycName) && (
              <span className="mt-1 block text-[9.5px] text-[#F59E0B]">
                {t("Le titulaire doit être vous-même")} ({kycName}) : {t("un compte au nom d'un tiers sera refusé.")}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
