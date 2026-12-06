import { createFileRoute } from "@tanstack/react-router";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import PlatformsSection from "@/components/site/PlatformsSection";
import CtaBand from "@/components/site/CtaBand";

export const Route = createFileRoute("/_authed/platforms")({
  head: () => ({ meta: [{ title: "Platforms · Fintex Capital" }] }),
  component: PlatformsPage,
});

const COMPARISON = [
  { label: "Multi-asset trading", mt5: "●", web: "●", app: "●" },
  { label: "Real-time charting", mt5: "●", web: "●", app: "●" },
  { label: "Expert advisors (EAs)", mt5: "●", web: "○", app: "○" },
  { label: "No-install browser access", mt5: "○", web: "●", app: "○" },
  { label: "Mobile push price alerts", mt5: "●", web: "●", app: "●" },
  { label: "Native UAE local market", mt5: "○", web: "○", app: "●" },
  { label: "Arabic-first interface", mt5: "○", web: "○", app: "●" },
  { label: "Available now", mt5: "●", web: "●", app: "Q2 2026" },
];

function PlatformsPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main>
        <section className="border-b border-border bg-gradient-to-b from-[#eaf2fb] to-white">
          <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8 lg:py-16">
            <p className="text-[11px] text-ink/40">Home / Platforms</p>
            <h1 className="mt-4 font-display text-[38px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[52px]">
              Trade anywhere.
            </h1>
            <p className="mt-4 max-w-[620px] text-[14px] leading-relaxed text-ink/55">
              Industry-standard MetaTrader 5 on desktop and web, plus our own native Fintex Trading App. Same orders, same
              fills, same instruments — pick the surface that fits the moment.
            </p>
          </div>
        </section>

        <PlatformsSection />

        <section className="bg-white py-14 lg:py-20">
          <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
            <p className="eyebrow">Choose your surface</p>
            <h2 className="mt-3 font-display text-[28px] font-extrabold tracking-[-0.025em] text-ink sm:text-[34px]">
              Three platforms. One liquidity pool.
            </h2>
            <p className="mt-3 max-w-[560px] text-[13.5px] leading-relaxed text-ink/55">
              Whichever interface you pick, the books, fills and instruments are identical. Switch any time.
            </p>

            <div className="mt-6 overflow-x-auto rounded-2xl border border-border">
              <table className="w-full min-w-[560px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border bg-secondary/50">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink/40">Feature</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">MT5 Desktop</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Web Trader</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Fintex App</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map((row) => (
                    <tr key={row.label} className="border-b border-border/60 last:border-0">
                      <td className="px-5 py-3 text-[12.5px] text-ink/60">{row.label}</td>
                      <td className="px-5 py-3 text-[13px] text-ink">{row.mt5}</td>
                      <td className="px-5 py-3 text-[13px] text-ink">{row.web}</td>
                      <td className="px-5 py-3 text-[13px] text-ink">{row.app}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-ink/40">
              ● Available · ○ Not available · All platforms execute against the same liquidity, prices and instruments.
            </p>
          </div>
        </section>

        <CtaBand />
      </main>
      <SiteFooter />
    </div>
  );
}