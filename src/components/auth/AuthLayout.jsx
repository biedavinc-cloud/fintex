import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import AuthBackdrop from "@/components/auth/AuthBackdrop";
import { FintexMark } from "@/components/brand/FintexLogo";

// Full-screen auth shell: dark CFD backdrop, glass card. The `dark` class pins the
// token palette so the card stays readable whatever theme the visitor picked.
// `icon` is still accepted by callers but no longer rendered: the brand mark heads every auth screen.
export function AuthLayout({ title, subtitle, footer, children }) {
  return (
    <div className="auth-shell dark relative flex min-h-screen items-center justify-center overflow-hidden bg-ui-bg px-4 py-10 text-foreground">
      <AuthBackdrop />
      <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
        <LanguageSwitch tone="app" />
      </div>

      <div className="relative w-full max-w-[420px]">
        <div className="mb-6 text-center">
          <div className="mb-7 flex items-center justify-center gap-2.5">
            <FintexMark size={40} />
            <span className="font-display text-[19px] font-extrabold tracking-[-0.02em] text-white">Fintex Capital</span>
          </div>
          <h1 className="font-display text-[27px] font-bold tracking-[-0.02em] text-white">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[13px] text-white/45">{subtitle}</p>}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0B1220]/85 p-7 shadow-[0_50px_110px_-45px_rgba(0,0,0,0.95)] backdrop-blur-xl">
          {children}
        </div>

        {footer && <p className="mt-5 text-center text-[12.5px] text-white/45">{footer}</p>}
      </div>
    </div>
  );
}