import AuthBackdrop from "@/components/auth/AuthBackdrop";
import { FintexMark } from "@/components/brand/FintexLogo";

// Full-screen auth shell: dark CFD backdrop, glass card. The `dark` class pins the
// token palette so the card stays readable whatever theme the visitor picked.
export function AuthLayout({ icon: Icon, title, subtitle, footer, children }) {
  return (
    <div className="auth-shell dark relative flex min-h-screen items-center justify-center overflow-hidden bg-[#060D18] px-4 py-10 text-foreground">
      <AuthBackdrop />

      <div className="relative w-full max-w-[420px]">
        <div className="mb-6 text-center">
          <div className="mb-5 flex items-center justify-center gap-2.5">
            <FintexMark size={34} />
            <span className="font-display text-[17px] font-extrabold tracking-[-0.02em] text-white">Fintex Capital</span>
          </div>
          <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-cta/30 bg-cta/12">
            <Icon className="h-5 w-5 text-cta" aria-hidden="true" />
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