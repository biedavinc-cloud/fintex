export default function Panel({ title, subtitle, actions, children, className = "", bodyClassName = "p-4" }) {
  return (
    <section className={`border border-ui-line bg-ui-panel ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-line px-4 py-2.5">
          <div>
            {title && (
              <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ui-muted">{title}</h2>
            )}
            {subtitle && <p className="mt-0.5 text-[10.5px] text-ui-subtle">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}