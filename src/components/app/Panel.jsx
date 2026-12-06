export default function Panel({ title, subtitle, actions, children, className = "", bodyClassName = "p-4" }) {
  return (
    <section className={`border border-[#1F2937] bg-[#111827] ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] px-4 py-2.5">
          <div>
            {title && (
              <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#9CA3AF]">{title}</h2>
            )}
            {subtitle && <p className="mt-0.5 text-[10.5px] text-[#6B7280]">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}