// Brand marks for the funding methods, drawn inline so no external asset is loaded.
export function MethodLogo({ id, className = "" }) {
  if (id === "usdt") {
    return (
      <svg viewBox="0 0 40 40" className={`h-7 w-7 ${className}`} aria-label="USDT">
        <circle cx="20" cy="20" r="19" fill="#26A17B" />
        <path d="M22.4 10h-4.8v4.1h-6v3.2h6v9.6c0 1 .8 1.9 1.9 1.9h1c1 0 1.9-.8 1.9-1.9v-9.6h6v-3.2h-6V10z" fill="#fff" opacity="0.92" />
        <text x="20" y="29" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">₮</text>
      </svg>
    );
  }

  if (id === "paypal") {
    return (
      <svg viewBox="0 0 78 24" className={`h-5 w-auto ${className}`} aria-label="PayPal">
        <text x="0" y="17" fontSize="16" fontWeight="800" fontStyle="italic" fill="#003087">Pay</text>
        <text x="28" y="17" fontSize="16" fontWeight="800" fontStyle="italic" fill="#009CDE">Pal</text>
      </svg>
    );
  }

  if (id === "cards") {
    return (
      <svg viewBox="0 0 78 26" className={`h-5 w-auto ${className}`} aria-label="Visa, Mastercard">
        <circle cx="30" cy="13" r="9.5" fill="#EB001B" />
        <circle cx="41" cy="13" r="9.5" fill="#F79E1B" fillOpacity="0.92" />
        <text x="55" y="17" fontSize="10" fontWeight="800" fontStyle="italic" fill="#1A1F71">VISA</text>
      </svg>
    );
  }

  if (id === "payunit") {
    return (
      <span className={`inline-flex items-center gap-1 rounded-[4px] bg-[#0B3B6F] px-1.5 py-0.5 ${className}`}>
        <span className="grid h-4 w-4 place-items-center rounded-[3px] bg-[#38BDF8] text-[8px] font-black text-[#04233F]">
          P
        </span>
        <span className="text-[10.5px] font-bold tracking-tight text-white">PayUnit</span>
      </span>
    );
  }

  if (id === "izichange") {
    return (
      <span className={`inline-flex items-baseline gap-0.5 ${className}`}>
        <span className="font-display text-[15px] font-extrabold tracking-tight text-[#0F9D58]">iZi</span>
        <span className="font-display text-[15px] font-extrabold tracking-tight text-[#0B1B33]">Change</span>
      </span>
    );
  }

  return (
    <svg viewBox="0 0 40 26" className={`h-5 w-auto ${className}`} aria-label="Bank transfer">
      <path d="M20 3 5 10v2h30v-2L20 3z" fill="#1F3A5F" />
      <rect x="9" y="13" width="3" height="8" fill="#1F3A5F" />
      <rect x="16" y="13" width="3" height="8" fill="#1F3A5F" />
      <rect x="23" y="13" width="3" height="8" fill="#1F3A5F" />
      <rect x="30" y="13" width="3" height="8" fill="#1F3A5F" />
      <rect x="5" y="22" width="30" height="2" fill="#1F3A5F" />
    </svg>
  );
}