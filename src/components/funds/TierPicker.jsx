import { TIERS, eurusdSpread, tierRank } from "@/lib/tiers";

// Account type chosen with the deposit. Lower tiers than the current one are not offered (no downgrade).
export default function TierPicker({ value, current = "Prime", onChange, light = false }) {
  const currentRank = tierRank(current);
  return (
    <div>
      <p className={`mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] ${light ? "text-[#9CA3AF]" : "text-[#6B7280]"}`}>
        Type de compte
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {TIERS.map((tier, index) => {
          const disabled = index < currentRank;
          const active = value === tier.key;
          return (
            <button
              key={tier.key}
              type="button"
              disabled={disabled}
              onClick={() => onChange(tier)}
              className={`border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                active ? "border-[#C8A96A]/70 bg-[#C8A96A]/10" : "border-[#1F2937] hover:border-[#374151]"
              }`}
            >
              <span className="flex items-center justify-between text-[11.5px] font-semibold text-[#F9FAFB]">
                {tier.name}
                {index === currentRank && <span className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-[#10B981]">Actuel</span>}
              </span>
              <span className="block text-[9px] uppercase tracking-[0.08em] text-[#6B7280]">
                dès ${tier.minDeposit.toLocaleString("en-US")} · {eurusdSpread(tier.key).toFixed(1)} pip
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
