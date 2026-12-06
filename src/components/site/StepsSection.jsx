import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

const STEPS = [
  {
    title: "Apply",
    detail: "Name, country, phone. Two minutes, no paperwork.",
    meta: "2 min",
  },
  {
    title: "Verify",
    detail: "One ID document. Reviewed by the compliance desk.",
    meta: "under 24h",
  },
  {
    title: "Fund",
    detail: "USDT, PayUnit, PayPal or bank transfer from $10.",
    meta: "from $10",
  },
  {
    title: "Trade",
    detail: "Suitability questionnaire, then live order entry.",
    meta: "instant",
  },
];

export default function StepsSection() {
  return (
    <section className="border-b border-border bg-card py-14 lg:py-20">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand">How it works</p>
            <h2 className="mt-2.5 font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[38px]">
              From application to first order.
            </h2>
          </div>
          <Link
            to="/onboarding"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
          >
            Start now <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <ol className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4 lg:gap-0">
          {STEPS.map((step, index) => (
            <li key={step.title} className="relative lg:pr-6">
              <div className="flex items-center gap-2 lg:block">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-brand/20 bg-brand/10 text-[11px] font-bold text-brand">
                  {index + 1}
                </span>
                {index < STEPS.length - 1 && (
                  <span className="hidden h-px flex-1 bg-gradient-to-r from-brand/25 to-transparent lg:mb-0 lg:mt-[-16px] lg:ml-10 lg:block" />
                )}
              </div>
              <div className="mt-3 lg:mt-4">
                <div className="flex items-baseline gap-2">
                  <h3 className="font-display text-[15.5px] font-bold text-ink">{step.title}</h3>
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink/30">{step.meta}</span>
                </div>
                <p className="mt-1.5 max-w-[230px] text-[12px] leading-relaxed text-ink/55">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-5 text-[11.5px] text-ink/50">
          <span>No minimum account size</span>
          <span className="h-3 w-px bg-border" />
          <span>Deposits from $10</span>
          <span className="h-3 w-px bg-border" />
          <span>Withdrawals from $100 once KYC is approved</span>
          <span className="h-3 w-px bg-border" />
          <span>Segregated client funds</span>
        </div>
      </div>
    </section>
  );
}