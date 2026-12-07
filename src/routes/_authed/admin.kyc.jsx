import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { adminListKyc } from "@/lib/admin-fns";
import KycReviewList from "@/components/admin/KycReviewList";

export const Route = createFileRoute("/_authed/admin/kyc")({
  head: () => ({ meta: [{ title: t("Vérifications KYC · Back-office Fintex") }] }),
  component: KycPage,
});

const FILTERS = [
  { key: "pending", label: "En attente" },
  { key: "verified", label: "Validés" },
  { key: "rejected", label: "Refusés" },
  { key: "all", label: "Tous" },
];

function KycPage() {
  const [docs, setDocs] = useState(null);
  const [filter, setFilter] = useState("pending");

  const load = useCallback(async () => {
    setDocs(await adminListKyc());
  }, []);

  useEffect(() => {
    load().catch(() => setDocs([]));
  }, [load]);

  const visible = (docs ?? []).filter((doc) => (filter === "all" ? true : doc.status === filter));

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Conformité</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Vérifications d'identité</h1>
      <p className="mt-1 text-[11px] text-[#9CA3AF]">
        Validez ou refusez les pièces transmises. Le statut du client passe automatiquement à « validé » lorsque tous
        ses documents sont acceptés.
      </p>

      <div className="mt-3 flex flex-wrap gap-1">
        {FILTERS.map((item) => {
          const count = (docs ?? []).filter((doc) => (item.key === "all" ? true : doc.status === item.key)).length;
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
              {item.label} {docs ? `(${count})` : ""}
            </button>
          );
        })}
      </div>

      <div className="mt-3 border border-[#1F2937] bg-[#111827]">
        {!docs ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
          </div>
        ) : (
          <KycReviewList docs={visible} onReviewed={load} />
        )}
      </div>
    </div>
  );
}