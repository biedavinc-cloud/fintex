import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { downloadCsv } from "@/lib/csv";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Download } from "lucide-react";
import { adminListPayments } from "@/lib/admin-fns";
import PaymentReviewList, { isActionable } from "@/components/admin/PaymentReviewList";

export const Route = createFileRoute("/_authed/admin/paiements")({
  head: () => ({ meta: [{ title: t("Paiements · Back-office Fintex") }] }),
  component: PaymentsPage,
});

const FILTERS = [
  { key: "queue", label: "À traiter" },
  { key: "deposit", label: "Dépôts" },
  { key: "withdrawal", label: "Retraits" },
  { key: "approved", label: "À payer" },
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
    if (filter === "queue") return isActionable(order);
    if (filter === "deposit" || filter === "withdrawal") return order.type === filter && isActionable(order);
    return order.status === filter;
  });

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Trésorerie</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Dépôts & retraits</h1>
      <div className="mt-2"><button
            type="button"
            disabled={!orders?.length}
            onClick={() => downloadCsv(`paiements-${new Date().toISOString().slice(0, 10)}.csv`, orders, [
              { label: "Référence", value: "reference" },
              { label: "Type", value: "type" },
              { label: "Client", value: (row) => row.client_email ?? "" },
              { label: "Montant", value: "amount" },
              { label: "Moyen", value: "provider" },
              { label: "Statut", value: "status" },
              { label: "Destination", value: "destination" },
              { label: "Référence externe", value: "external_ref" },
              { label: "Créé", value: "created_date" },
            ])}
            className="inline-flex items-center gap-1.5 border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button></div>
      <p className="mt-1 text-[11px] text-[#9CA3AF]">
        Ouvrez une opération pour voir le dossier du client et les contrôles automatiques. Un dépôt n'est crédité
        qu'après vérification des fonds reçus ; un retrait est approuvé, puis marqué payé avec la référence d'envoi. Un
        retrait refusé est automatiquement recrédité.
      </p>

      <div className="mt-3 flex flex-wrap gap-1">
        {FILTERS.map((item) => {
          const count = (orders ?? []).filter((order) => {
            if (item.key === "all") return true;
            if (item.key === "queue") return isActionable(order);
            if (item.key === "deposit" || item.key === "withdrawal") return order.type === item.key && isActionable(order);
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