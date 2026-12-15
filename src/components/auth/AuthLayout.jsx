import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import AuthBackdrop from "@/components/auth/AuthBackdrop";
import { FintexMark } from "@/components/brand/FintexLogo";
import ThemeToggle from "@/components/site/ThemeToggle";

// Full-screen auth shell: CFD backdrop and glass card, in the visitor's day or night theme.
// `icon` is still accepted by callers but no longer rendered: the brand mark heads every auth screen.
export function AuthLayout({ title, subtitle, footer, children }) {
  return (
    <div className="auth-shell relative flex min-h-screen items-center justify-center overflow-hidden bg-ui-bg px-4 py-10 text-foreground">
      <AuthBackdrop />
      <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
        <ThemeToggle tone="app" />
        <LanguageSwitch tone="app" />
      </div>

      <div className="relative w-full max-w-[420px]">
        <div className="mb-6 text-center">
          <div className="mb-7 flex items-center justify-center gap-2.5">
            <FintexMark size={40} />
            <span className="font-display text-[19px] font-extrabold tracking-[-0.02em] text-ink dark:text-white">Fintex Capital</span>
          </div>
          <h1 className="font-display text-[27px] font-bold tracking-[-0.02em] text-ink dark:text-white">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[13px] text-ink/55 dark:text-white/45">{subtitle}</p>}
        </div>

        <div className="rounded-2xl border border-border bg-card/90 p-7 shadow-[0_40px_90px_-45px_rgba(15,23,42,0.45)] dark:border-white/10 dark:bg-[#0B1220]/85 dark:shadow-[0_50px_110px_-45px_rgba(0,0,0,0.95)] backdrop-blur-xl">
          {children}
        </div>

        {footer && <p className="mt-5 text-center text-[12.5px] text-ink/55 dark:text-white/45">{footer}</p>}
      </div>
    </div>
  );
}