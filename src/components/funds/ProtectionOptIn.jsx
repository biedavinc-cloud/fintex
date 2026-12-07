import { ShieldCheck } from "lucide-react";
import { protectionOffer } from "@/lib/automation";

const money = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// Opt-in to protected trades on the first deposit: shows the exact terms for the amount typed.
export default function ProtectionOptIn({ protection, firstDepositDone, amount, checked, onChange, light = false }) {
  if (!protection?.enabled || firstDepositDone) return null;
  const offer = protectionOffer(protection, Number(amount) || 0);
  const box = light ? "border-[#1F2937] bg-[#0B111C]" : "border-[#1F2937] bg-[#0B111C]";

  if (!offer) {
    return (
      <p className={`border ${box} px-3 py-2 text-[10.5px] leading-relaxed text-[#9CA3AF]`}>
        <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[#C8A96A]" />
        Trades protégés : à partir d'un premier dépôt de ${money(protection.min_deposit)}, jusqu'à{" "}
        {Math.max(...protection.brackets.map((item) => item.pct))} % de vos pertes de trading remboursées.
      </p>
    );
  }
  return (
    <label className={`flex cursor-pointer gap-2.5 border px-3 py-2.5 ${checked ? "border-[#C8A96A]/60 bg-[#C8A96A]/10" : box}`}>
      <input type="checkbox" className="mt-0.5 accent-[#C8A96A]" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="text-[10.5px] leading-relaxed text-[#D1D5DB]">
        <span className="font-semibold text-[#F9FAFB]">Activer les trades protégés</span> · ${money(offer.capital)} protégés pendant{" "}
        {offer.window_days} jours : si vous perdez en tradant, {offer.refund_pct} % de la perte vous est remboursé (jusqu'à $
        {money(offer.max_refund)}).
        {offer.premium > 0 && ` Prime unique : $${money(offer.premium)}.`}
        {offer.min_lots > 0 && ` Volume minimum : ${offer.min_lots} lot(s) sur la période.`}
        {Number(amount) > protection.max_protected && ` Seuls $${money(protection.max_protected)} sont protégés.`}{" "}
        Uniquement sur votre premier dépôt.
      </span>
    </label>
  );
}
