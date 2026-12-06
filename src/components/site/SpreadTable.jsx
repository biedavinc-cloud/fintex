import { useState } from "react";

const TIERS = [
  { key: "prime", label: "Prime", min: "$100+" },
  { key: "pro", label: "Pro", min: "$1,000+" },
  { key: "elite", label: "Elite", min: "$10,000+" },
];

const ROWS = [
  { tag: "FX MAJOR", symbol: "EUR/USD", unit: "pips", prime: 1.2, pro: 1.0, elite: 0.8 },
  { tag: "FX MAJOR", symbol: "GBP/USD", unit: "pips", prime: 1.6, pro: 1.4, elite: 1.1 },
  { tag: "FX MAJOR", symbol: "USD/JPY", unit: "pips", prime: 1.8, pro: 1.5, elite: 1.2 },
  { tag: "METAL", symbol: "XAU/USD", note: "· Gold", unit: "pips", prime: 3.0, pro: 2.6, elite: 2.2 },
  { tag: "INDEX", symbol: "US500", note: "· S&P", unit: "pts", prime: 0.6, pro: 0.5, elite: 0.4 },
  { tag: "ENERGY", symbol: "USOIL", note: "· WTI", unit: "USD", prime: 0.05, pro: 0.04, elite: 0.03 },
  { tag: "INDEX", symbol: "NAS100", note: "· NASDAQ", unit: "pts", prime: 1.8, pro: 1.5, elite: 1.2 },
  { tag: "METAL", symbol: "XAG/USD", note: "· Silver", unit: "pips", prime: 2.6, pro: 2.3, elite: 2.0 },
];

export default function SpreadTable() {
  const [tier, setTier] = useState("prime");

  return (
    <section className="bg-cream py-16 lg:py-24">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <p className="eyebrow">Moteur de prix en direct</p>
        <h2 className="mt-3 max-w-[620px] font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[38px]">
          Des spreads qui suivent votre niveau.
        </h2>
        <p className="mt-3 max-w-[560px] text-[13.5px] leading-relaxed text-ink/55">
          Choisissez un niveau : chaque instrument se met à jour instantanément. Aucune commission, quel que soit le niveau · le coût est dans le spread.
        </p>

        <div className="mt-8 inline-flex rounded-full border border-ink/10 bg-card p-1">
          {TIERS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTier(item.key)}
              className={`rounded-full px-4 py-2 text-[12px] font-semibold transition-colors ${
                tier === item.key ? "bg-navy text-white" : "text-ink/55 hover:text-ink"
              }`}
            >
              {item.label}
              <span className={`ml-1.5 text-[10px] ${tier === item.key ? "text-white/50" : "text-ink/35"}`}>
                {item.min}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-5 overflow-hidden rounded-2xl border border-ink/10 bg-card">
          <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
            {ROWS.map((row) => (
              <div key={row.symbol} className="bg-card px-5 py-5">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-ink/35">{row.tag}</p>
                <p className="mt-2 font-display text-[15px] font-bold text-ink">
                  {row.symbol} {row.note && <span className="font-medium text-ink/40">{row.note}</span>}
                </p>
                <p className="tnum mt-2 flex items-baseline gap-1">
                  <span className="font-display text-[26px] font-extrabold leading-none tracking-tight text-ink">
                    {row[tier]}
                  </span>
                  <span className="text-[11px] font-medium text-ink/40">{row.unit}</span>
                </p>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-ink/40">
          Spreads variables : ils peuvent s'élargir lors des annonces économiques et du rollover. Les valeurs en direct s'affichent dans le terminal.
        </p>
      </div>
    </section>
  );
}