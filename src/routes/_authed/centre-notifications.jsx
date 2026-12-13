import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { BellOff, CheckCheck, Loader2 } from "lucide-react";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "@/lib/account-fns";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import { Badge, GhostButton } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/centre-notifications")({
  head: () => ({ meta: [{ title: t("Centre de notifications · Fintex Capital") }] }),
  component: NotificationsPage,
});

const SEVERITY = { info: "info", success: "up", warning: "warn", critical: "down" };
const CATEGORY_LABEL = {
  system: "Système",
  kyc: "KYC",
  payment: "Paiement",
  trade: "Trading",
  security: "Sécurité",
  marketing: "Information",
  partner: "Partenaire",
  account: "Compte",
};

function NotificationsPage() {
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    setItems(await listNotifications());
  }, []);

  useEffect(() => {
    load().catch(() => setItems([]));
  }, [load]);

  const markRead = async (item) => {
    if (item.read) return;
    try {
      await markNotificationRead({ data: { id: item.id } });
      setItems((previous) => previous.map((row) => (row.id === item.id ? { ...row, read: true } : row)));
    } catch (error) {
      toast.error("Impossible de marquer comme lu");
    }
  };

  const markAll = async () => {
    try {
      await markAllNotificationsRead();
      await load();
      toast.success("Toutes les notifications sont lues");
    } catch (error) {
      toast.error(error?.message || "Action impossible");
    }
  };

  const rows = (items ?? []).filter((item) => (filter === "unread" ? !item.read : true));
  const unread = (items ?? []).filter((item) => !item.read).length;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Boîte de réception"
        title="Centre de notifications"
        subtitle="Validations KYC, mouvements de fonds, alertes de trading et messages de la plateforme."
        actions={
          <GhostButton className="inline-flex items-center gap-1.5" onClick={markAll} disabled={unread === 0}>
            <CheckCheck className="h-3.5 w-3.5" /> Tout marquer comme lu
          </GhostButton>
        }
      />

      <div className="flex flex-wrap items-center gap-1">
        {[
          ["all", `Toutes${items ? ` (${items.length})` : ""}`],
          ["unread", `Non lues${items ? ` (${unread})` : ""}`],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
              filter === key
                ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                : "border-ui-line text-ui-muted hover:text-ui-strong"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 border border-ui-line bg-ui-panel">
        {!items ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <BellOff className="mx-auto h-5 w-5 text-ui-faint" />
            <p className="mt-2 text-[11.5px] text-ui-subtle">
              {filter === "unread" ? "Aucune notification non lue." : "Aucune notification pour le moment."}
            </p>
          </div>
        ) : (
          rows.map((item) => (
            <div
              key={item.id}
              className={`border-b border-ui-line/70 px-4 py-3 last:border-0 ${item.read ? "" : "bg-[#141E2E]"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={SEVERITY[item.severity] ?? "neutral"}>{CATEGORY_LABEL[item.category] ?? item.category}</Badge>
                    {!item.read && <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />}
                    <p className={`text-[11.5px] font-semibold ${item.read ? "text-ui-body" : "text-ui-strong"}`}>
                      {item.title}
                    </p>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ui-muted">{item.message}</p>
                  <p className="mt-1 text-[9px] text-ui-faint">{formatDateTime(item.created_date)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.link && (
                    <Link
                      to={item.link}
                      onClick={() => markRead(item)}
                      className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#10B981] hover:underline"
                    >
                      Ouvrir
                    </Link>
                  )}
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => markRead(item)}
                      className="border border-ui-line px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-ui-muted hover:text-ui-strong"
                    >
                      Lu
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}