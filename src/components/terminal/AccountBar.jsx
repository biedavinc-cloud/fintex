import { formatMoney } from "@/lib/instruments";

export default function AccountBar({ equity, balance, freeMargin, marginLevel, floating, loading }) {
  const positive = floating >= 0;
  const cells = [
    { label: "Fonds propres", value: `$${formatMoney(equity)}`, tone: "default" },
    { label: "Solde", value: `$${formatMoney(balance)}`, tone: "default" },
    { label: "Marge libre", value: `$${formatMoney(Math.max(freeMargin, 0))}`, tone: "default" },
    { label: "Niveau de marge", value: marginLevel > 0 ? `${formatMoney(marginLevel, 0)}%` : "—", tone: "default" },
    {
      label: "P&L latent",
      value: `${positive ? "+" : "−"}$${formatMoney(Math.abs(floating))}`,
      tone: positive ? "up" : "down",
    },
  ];

  return (
    <div className="grid grid-cols-2 divide-[#1F2937] border border-[#1F2937] bg-[#111827] sm:grid-cols-3 lg:grid-cols-5 lg:divide-x">
      {cells.map((cell) => (
        <div key={cell.label} className="px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#6B7280]">{cell.label}</p>
          <p
            className={`tnum mt-1 text-[17px] font-semibold leading-none ${
              cell.tone === "up"
                ? "text-[#10B981] [text-shadow:0_0_18px_rgba(16,185,129,0.45)]"
                : cell.tone === "down"
                  ? "text-[#EF4444] [text-shadow:0_0_18px_rgba(239,68,68,0.45)]"
                  : "text-[#F9FAFB]"
            } ${loading ? "opacity-40" : ""}`}
          >
            {cell.value}
          </p>
        </div>
      ))}
    </div>
  );
}