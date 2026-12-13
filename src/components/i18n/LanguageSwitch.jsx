import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { getLang, setLanguage } from "@/i18n/core";

const LANGUAGES = [
  { code: "en", short: "EN", label: "English" },
  { code: "fr", short: "FR", label: "Français" },
];

// Language menu (dropdown). The choice is kept in a cookie (fx_lang) and the page reloads in the new language.
export function LanguageSwitch({ className = "", tone = "dark" }) {
  const lang = getLang();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = LANGUAGES.find((item) => item.code === lang) ?? LANGUAGES[0];

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const trigger =
    tone === "light"
      ? "border-border text-foreground/75 hover:text-foreground"
      : tone === "app"
        ? "border-ui-line text-ui-muted hover:text-ui-strong"
        : "border-white/15 text-white/70 hover:text-white";
  const menu = tone === "light" ? "border-border bg-background text-foreground" : "border-ui-line bg-ui-panel text-ui-body";

  return (
    <div ref={ref} className={`relative inline-flex shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language"
        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold tracking-[0.06em] transition-colors ${trigger}`}
      >
        <Globe className="h-3.5 w-3.5" />
        {current.short}
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Language" className={`absolute right-0 top-full z-50 mt-1.5 min-w-[150px] overflow-hidden rounded-lg border py-1 shadow-xl ${menu}`}>
          {LANGUAGES.map((item) => (
            <li key={item.code}>
              <button
                type="button"
                role="option"
                aria-selected={item.code === lang}
                lang={item.code}
                onClick={() => {
                  setOpen(false);
                  if (item.code !== lang) setLanguage(item.code);
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] hover:bg-[#10B981]/10"
              >
                <span>
                  <span className="mr-2 text-[10px] font-bold opacity-60">{item.short}</span>
                  {item.label}
                </span>
                {item.code === lang && <Check className="h-3.5 w-3.5 text-[#10B981]" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
