export default function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="mb-4 flex flex-col gap-3 border-b border-[#1F2937] pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">{eyebrow}</p>
        )}
        <h1 className="mt-1 font-display text-[22px] font-bold tracking-tight text-[#F9FAFB]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[680px] text-[12px] leading-relaxed text-[#9CA3AF]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}