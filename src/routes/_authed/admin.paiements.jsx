import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { adminListPayments } from "@/lib/admin-fns";
import PaymentReviewList from "@/components/admin/PaymentReviewList";

export const Route = createFileRoute("/_authed/admin/paiements")({
  head: () => ({ meta: [{ title: "Paiements · Back-office Fintex" }] }),
  component: PaymentsPage,
});

const FILTERS = [
  { key: "queue", label: "À valider" },
  { key: "completed", label: "Traités" },
  { key: "rejected", label: "Refusés" },
  { key: "all", label: "Tous" },
];

function PaymentsPage() {
  const [orders, setOrders] = useState(null);
  const [filter, setFilter] = useState("queue");

  const load = useCallback(async () => {
    setOrders(await adminListPayments());
  }, []);

  useEffect(() => {
    load().catch(() => setOrders([]));
  }, [load]);

  const visible = (orders ?? []).filter((order) => {
    if (filter === "all") return true;
    if (filter === "queue") return ["pending", "awaiting_review"].includes(order.status);
    return order.status === filter;
  });

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Trésorerie</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Dépôts & retraits</h1>
      <p className="mt-1 text-[11px] text-[#9CA3AF]">
        Vérifiez la réception des fonds (USDT, PayUnit, PayPal, virement) avant de créditer le compte du client. Un
        retrait refusé est automatiquement recrédité.
      </p>

      <div className="mt-3 flex flex-wrap gap-1">
        {FILTERS.map((item) => {
          const count = (orders ?? []).filter((order) => {
            if (item.key === "all") return true;
            if (item.key === "queue") return ["pending", "awaiting_review"].includes(order.status);
            return order.status === item.key;
          }).length;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                filter === item.key
                  ? "border-[#C8A96A]/50 bg-[#C8A96A]/10 text-[#C8A96A]"
                  : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
              }`}
            >
              {item.label} {orders ? `(${count})` : ""}
            </button>
          );
        })}
      </div>

      <div className="mt-3 border border-[#1F2937] bg-[#111827]">
        {!orders ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
          </div>
        ) : (
          <PaymentReviewList orders={visible} onReviewed={load} />
        )}
      </div>
    </div>
  );
}