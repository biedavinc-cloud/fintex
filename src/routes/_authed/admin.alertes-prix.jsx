import { t } from "@/i18n/core";
import { uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Bell, Loader2 } from "lucide-react";
import { db } from "@/api/client";

export const Route = createFileRoute("/_authed/admin/alertes-prix")({
  head: () => ({ meta: [{ title: t("Alertes de prix · Back-office Fintex") }] }),
  component: PriceAlertsPage,
});

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

const FILTERS = [
  { key: "active", label: "Actives" },
  { key: "triggered", label: "Déclenchées" },
  { key: "cancelled", label: "Annulées" },
  { key: "all", label: "Toutes" },
];

const STATUS_TONE = {
  active: "border-[#38BDF8]/40 text-[#38BDF8]",
  triggered: "border-[#10B981]/40 text-[#10B981]",
  cancelled: "border-[#1F2937] text-[#6B7280]",
};

function PriceAlertsPage() {
  const [alerts, setAlerts] = useState([]);
  const [users, setUsers] = useState([]);
  const [filter, setFilter] = useState("active");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const [rows, people] = await Promise.all([
      db.entities.PriceAlert.list("-created_date", 200),
      db.entities.User.list(),
    ]);
    setAlerts(asList(rows));
    setUsers(asList(people));
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch(() => setLoading(false));
  }, [load]);

  const emailOf = useMemo(() => {
    const map = new Map(users.map((user) => [user.id, user.email]));
    return (id) => map.get(id) ?? "—";
  }, [users]);

  const visible = filter === "all" ? alerts : alerts.filter((alert) => alert.status === filter);

  const cancel = async (alert) => {
    setBusy(alert.id);
    try {
      await db.entities.PriceAlert.update(alert.id, { status: "cancelled" });
      toast.success("Alerte annulée");
      await load();
    } catch (error) {
      toast.error(error?.message || "Action impossible");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Supervision</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Alertes de prix</h1>
      <p className="mt-1 max-w-[640px] text-[11px] leading-relaxed text-[#9CA3AF]">
        Toutes les alertes configurées par les clients, avec leur statut et le niveau surveillé.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-1 border border-[#1F2937] bg-[#111827] px-2 py-2">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors ${
              filter === item.key ? "bg-[#182234] text-[#F9FAFB]" : "text-[#6B7280] hover:text-[#9CA3AF]"
            }`}
          >
            {item.label}
          </button>
        ))}
        <span className="ml-auto px-2 text-[10px] text-[#6B7280]">{visible.length} alerte(s)</span>
      </div>

      <section className="mt-3 border border-[#1F2937] bg-[#111827]">
        {loading ? (
          <div className="grid place-items-center py-16">
            <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
          </div>
        ) : visible.length === 0 ? (
          <div className="px-4 py-16 text-center">
            <Bell className="mx-auto h-5 w-5 text-[#374151]" />
            <p className="mt-2 text-[11px] text-[#6B7280]">Aucune alerte dans ce filtre.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-[#1F2937] text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
                  <th className="px-4 py-2 font-semibold">Client</th>
                  <th className="px-3 py-2 font-semibold">Instrument</th>
                  <th className="px-3 py-2 font-semibold">Condition</th>
                  <th className="px-3 py-2 font-semibold">Cible</th>
                  <th className="px-3 py-2 font-semibold">Statut</th>
                  <th className="px-3 py-2 font-semibold">Créée</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {visible.map((alert) => (
                  <tr key={alert.id} className="border-b border-[#1F2937]/60 text-[11.5px]">
                    <td className="px-4 py-2 text-[#D1D5DB]">{emailOf(alert.created_by_id)}</td>
                    <td className="px-3 py-2 font-semibold text-[#F9FAFB]">{alert.symbol}</td>
                    <td className="px-3 py-2 text-[#9CA3AF]">
                      {alert.direction === "above" ? "Au-dessus de" : "En dessous de"}
                    </td>
                    <td className="tnum px-3 py-2 text-[#F9FAFB]">{alert.target_price}</td>
                    <td className="px-3 py-2">
                      <span className={`border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] ${STATUS_TONE[alert.status] ?? STATUS_TONE.active}`}>
                        {alert.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[10px] text-[#6B7280]">
                      {alert.created_date ? new Date(alert.created_date).toLocaleDateString(uiLocale()) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {alert.status === "active" && (
                        <button
                          type="button"
                          onClick={() => cancel(alert)}
                          disabled={busy === alert.id}
                          className="border border-[#1F2937] px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:border-[#EF4444]/40 hover:text-[#EF4444] disabled:opacity-50"
                        >
                          {busy === alert.id ? "…" : "Annuler"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}