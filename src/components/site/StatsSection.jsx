const STATS = [
  { value: "AED 30M", label: "Capital libéré" },
  { value: "Cat. 1", label: "Licence CMA" },
  { value: "1:400", label: "Levier maximum" },
  { value: "20", label: "Instruments négociables" },
];

export default function StatsSection() {
  return (
    <section className="border-y border-border bg-card py-14">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="eyebrow">En chiffres</p>
            <h2 className="mt-3 font-display text-[28px] font-extrabold tracking-[-0.025em] text-ink sm:text-[34px]">
              Des faits, pas des slogans.
            </h2>
          </div>
          <p className="max-w-[380px] text-[13px] leading-relaxed text-ink/50">
            Des éléments vérifiables : régulateur, capital, conservation des fonds, périmètre.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="bg-card px-6 py-7">
              <p className="font-display text-[26px] font-extrabold leading-none tracking-tight text-ink sm:text-[32px]">
                {stat.value}
              </p>
              <p className="mt-2 text-[11.5px] font-medium uppercase tracking-[0.12em] text-ink/45">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}