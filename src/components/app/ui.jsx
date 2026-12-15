const BASE = "w-full border border-ui-line bg-ui-inset px-3 py-2 text-[12px] text-ui-strong placeholder:text-ui-subtle focus:border-[#10B981]/60 focus:outline-none";

export function TextField({ label, hint, error, className = "", ...props }) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">{label}</span>}
      <input {...props} aria-invalid={error ? true : undefined} className={`${BASE} ${error ? "!border-[#EF4444]" : ""} ${className}`} />
      {error && <span className="mt-1 block text-[10px] text-[#EF4444]">{error}</span>}
      {!error && hint && <span className="mt-1 block text-[10px] text-ui-subtle">{hint}</span>}
    </label>
  );
}

export function SelectField({ label, hint, className = "", children, ...props }) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">{label}</span>}
      <select {...props} className={`${BASE} ${className}`}>
        {children}
      </select>
      {hint && <span className="mt-1 block text-[10px] text-ui-subtle">{hint}</span>}
    </label>
  );
}

export function TextAreaField({ label, hint, className = "", ...props }) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">{label}</span>}
      <textarea {...props} className={`${BASE} min-h-[96px] resize-y ${className}`} />
      {hint && <span className="mt-1 block text-[10px] text-ui-subtle">{hint}</span>}
    </label>
  );
}

export function PrimaryButton({ className = "", children, ...props }) {
  return (
    <button
      {...props}
      className={`bg-[#10B981] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ className = "", children, ...props }) {
  return (
    <button
      {...props}
      className={`border border-ui-line px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ui-muted transition-colors hover:border-[#10B981]/40 hover:text-ui-strong disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

export function DangerButton({ className = "", children, ...props }) {
  return (
    <button
      {...props}
      className={`border border-[#EF4444]/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#EF4444] transition-colors hover:bg-[#EF4444]/10 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

const TONES = {
  up: "bg-[#10B981]/15 text-[#10B981]",
  down: "bg-[#EF4444]/15 text-[#EF4444]",
  neutral: "bg-ui-line text-ui-muted",
  warn: "bg-[#F59E0B]/15 text-[#F59E0B]",
  info: "bg-[#3B82F6]/15 text-[#60A5FA]",
};

export function Badge({ tone = "neutral", children, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] ${TONES[tone] ?? TONES.neutral} ${className}`}
    >
      {children}
    </span>
  );
}