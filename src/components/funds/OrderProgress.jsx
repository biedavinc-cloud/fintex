import { orderSteps } from "@/lib/orders";
import { formatDateTime } from "@/lib/format";

export const CLIENT_STATUS = {
  pending: { tone: "warn", label: "En attente" },
  awaiting_review: { tone: "info", label: "En validation" },
  approved: { tone: "info", label: "Approuvé · paiement en cours" },
  completed: { tone: "up", label: "Traité" },
  rejected: { tone: "down", label: "Refusé" },
  cancelled: { tone: "neutral", label: "Annulé" },
};

export const clientStatus = (order) => {
  if (order.type === "withdrawal" && order.status === "pending") return { tone: "warn", label: "En revue" };
  if (order.type === "deposit" && order.status === "pending") return { tone: "warn", label: "En attente de paiement" };
  return CLIENT_STATUS[order.status] ?? CLIENT_STATUS.pending;
};

// Compact three-step tracker; a rejected or cancelled order stops at the step it reached.
export default function OrderProgress({ order }) {
  const steps = orderSteps(order);
  const stopped = ["rejected", "cancelled"].includes(order.status);
  const reached = order.status === "completed" ? steps.length - 1 : Math.max(0, steps.findIndex((step) => step.key === order.status));
  return (
    <ol className="mt-1.5 flex items-center gap-1">
      {steps.map((step, index) => {
        const done = index <= reached && !(stopped && index > reached);
        const failed = stopped && index === reached + 1;
        return (
          <li key={step.key} className="flex items-center gap-1" title={step.at ? formatDateTime(step.at) : undefined}>
            {index > 0 && <span className={`h-px w-4 ${done ? "bg-[#10B981]" : "bg-[#1F2937]"}`} />}
            <span
              className={`h-1.5 w-1.5 rounded-full ${done ? "bg-[#10B981]" : failed ? "bg-[#EF4444]" : "bg-[#374151]"}`}
            />
            <span className={`text-[9px] ${done ? "text-[#9CA3AF]" : failed ? "text-[#EF4444]" : "text-[#4B5563]"}`}>
              {failed ? (order.status === "rejected" ? "Refusé" : "Annulé") : step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
