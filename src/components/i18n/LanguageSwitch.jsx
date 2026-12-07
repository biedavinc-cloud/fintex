import { getLang, setLanguage } from "@/i18n/core";

// FR | EN toggle. The choice is kept in a cookie (fx_lang) and the page reloads in the new language.
export function LanguageSwitch({ className = "", tone = "dark" }) {
  const lang = getLang();
  const base =
    tone === "light" ? "border-border text-muted-foreground" : tone === "app" ? "border-[#1F2937] text-[#6B7280]" : "border-white/15 text-white/55";
  return (
    <div role="group" aria-label="Langue / Language" className={`inline-flex shrink-0 overflow-hidden rounded-full border text-[10.5px] font-bold ${base} ${className}`}>
      {[
        ["fr", "FR"],
        ["en", "EN"],
      ].map(([code, label]) => (
        <button
          key={code}
          type="button"
          lang={code}
          onClick={() => code !== lang && setLanguage(code)}
          aria-pressed={code === lang}
          className={`px-2.5 py-1 tracking-[0.08em] transition-colors ${
            code === lang ? "bg-[#10B981] text-[#04231A]" : tone === "light" ? "hover:text-foreground" : "hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
