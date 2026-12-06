export default function StatCard({ label, value, hint, tone }) {
  const color =
    tone === "up" ? "text-[#10B981]" : tone === "down" ? "text-[#EF4444]" : "text-[#F9FAFB]";
  return (
    <div className="border border-[#1F2937] bg-[#111827] px-4 py-3">
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#6B7280]">{label}</p>
      <p className={`tnum mt-1.5 text-[19px] font-semibold leading-none ${color}`}>{value}</p>
      {hint && <p className="mt-1.5 text-[10px] text-[#6B7280]">{hint}</p>}
    </div>
  );
}