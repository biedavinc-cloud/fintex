const MARQUEE = [
  "Licence CMA catégorie 1",
  "Licence n° 20200000258",
  "Licence AOFA n° L15955/MT",
  "Capital libéré $8,2M",
  "Fonds clients ségrégués",
  "Basé à Chypre · agréé aux Émirats",
  "Levier jusqu'à 1:400",
];

export default function TrustStrip() {
  return (
    <div className="overflow-hidden border-b border-ink/10 bg-ink/[0.03] py-3">
      <div className="flex w-max animate-[marquee_75s_linear_infinite] gap-10 whitespace-nowrap [animation:marquee_75s_linear_infinite] motion-reduce:animate-none">
        {[...MARQUEE, ...MARQUEE, ...MARQUEE].map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/45"
          >
            <span className="h-1 w-1 rounded-full bg-brand/50" />
            {item}
          </span>
        ))}
      </div>
      <style>{`@keyframes marquee { from { transform: translateX(0); } to { transform: translateX(-33.333%); } }`}</style>
    </div>
  );
}