import { Link } from "@tanstack/react-router";

/**
 * Fintex Capital identity: a navy shield-square holding three ascending
 * emerald bars crossed by a white momentum arrow, plus the wordmark.
 * `variant="dark"` renders the wordmark for dark backgrounds.
 */
export function FintexMark({ size = 34, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className={className}
      role="img"
      aria-label="Fintex Capital"
    >
      <defs>
        <linearGradient id="fintex-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0E1A2B" />
          <stop offset="100%" stopColor="#16283F" />
        </linearGradient>
        <linearGradient id="fintex-mark-bar" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="11" fill="url(#fintex-mark-bg)" stroke="#34D399" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="10" y="23" width="4.2" height="8" rx="1.2" fill="url(#fintex-mark-bar)" />
      <rect x="17.4" y="18" width="4.2" height="13" rx="1.2" fill="url(#fintex-mark-bar)" />
      <rect x="24.8" y="12" width="4.2" height="19" rx="1.2" fill="url(#fintex-mark-bar)" />
      <path d="M9.5 19.5L17 13.2L22.6 16.4L30.6 8.6" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M25.6 8.2L31 8.2L31 13.4" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export default function FintexLogo({ dark = false, size = 34, compact = false, to = "/", className = "" }) {
  return (
    <Link to={to} className={`flex items-center gap-2.5 ${className}`}>
      <FintexMark size={size} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display text-[18px] font-extrabold tracking-[-0.02em] ${dark === "app" ? "text-ui-strong" : dark ? "text-white" : "text-ink"}`}
          >
            Fintex
          </span>
          <span
            className={`mt-[3px] text-[8.5px] font-semibold uppercase tracking-[0.34em] ${
              dark === "app" ? "text-ui-subtle" : dark ? "text-white/45" : "text-ink/45"
            }`}
          >
            Capital
          </span>
        </span>
      )}
    </Link>
  );
}