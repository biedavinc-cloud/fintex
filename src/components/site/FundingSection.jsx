import { Link } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowUpFromLine, Clock, ShieldCheck } from "lucide-react";
import { MethodLogo } from "@/components/site/PaymentLogos";
import { MIN_DEPOSIT, MIN_WITHDRAWAL } from "@/lib/psp";

const METHODS = [
  { id: "usdt", name: "USDT · TRC20", note: "Vérifié on-chain, crédit automatique" },
  { id: "payunit", name: "PayUnit", note: "Orange Money · MTN · carte, crédit automatique" },
  { id: "paypal", name: "PayPal", note: "Compte PayPal, crédit automatique" },
  { id: "cards", name: "Visa / Mastercard", note: "Via PayPal ou PayUnit" },
  { id: "izichange", name: "iZiChange", note: "Achat d'USDT en mobile money" },
  { id: "bank", name: "Virement bancaire", note: "SWIFT · 1 à 2 jours ouvrés" },
];

const FACTS = [
  { icon: ArrowDownToLine, label: "Dépôt minimum", value: `$${MIN_DEPOSIT}` },
  { icon: ArrowUpFromLine, label: "Retrait minimum", value: `$${MIN_WITHDRAWAL}` },
  { icon: Clock, label: "Traitement des retraits", value: "Sous 24 h ouvrées" },
];

export default function FundingSection() {
  return (
    <section className="bg-cream py-16 lg:py-24">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
          <div>
            <p className="eyebrow">Dépôts · Retraits</p>
            <h2 className="mt-3 font-display text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[38px]">
              Alimentez votre compte.
              <br />
              Retirez-les quand vous voulez.
            </h2>
            <p className="mt-4 max-w-[420px] text-[13.5px] leading-relaxed text-ink/55">
              Crypto, mobile money, PayPal ou virement : PayUnit, PayPal et USDT sont crédités automatiquement dès la confirmation du paiement, le virement après vérification par le desk. Les retraits sont traités après validation KYC, sans frais de dépôt.
            </p>

            <div className="mt-6 grid gap-2 sm:grid-cols-3">
              {FACTS.map((fact) => (
                <div key={fact.label} className="rounded-xl border border-ink/10 bg-card px-3 py-3">
                  <fact.icon className="h-3.5 w-3.5 text-brand" />
                  <p className="mt-1.5 font-display text-[15px] font-bold leading-none text-ink">{fact.value}</p>
                  <p className="mt-1 text-[10px] uppercase tracking-[0.1em] text-ink/40">{fact.label}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                to="/gestion-fonds"
                className="inline-flex items-center gap-1.5 rounded-full bg-navy px-5 py-2.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-navy/90"
              >
                Gérer mes fonds
              </Link>
              <span className="flex items-center gap-1.5 text-[11.5px] text-ink/45">
                <ShieldCheck className="h-3.5 w-3.5 text-up" /> Fonds clients ségrégués
              </span>
            </div>
          </div>

          <div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {METHODS.map((method) => (
                <div
                  key={method.id}
                  className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-card px-4 py-4 transition-shadow hover:shadow-[0_18px_40px_-30px_rgba(10,31,68,0.55)]"
                >
                  <span className="grid h-9 w-12 shrink-0 place-items-center">
                    <MethodLogo id={method.id} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display text-[13.5px] font-bold text-ink">{method.name}</p>
                    <p className="truncate text-[10.5px] text-ink/45">{method.note}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-ink/45">
              Tous les montants sont libellés et crédités en USD, devise de règlement de la plateforme.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}