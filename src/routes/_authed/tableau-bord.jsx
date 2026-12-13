import { t } from "@/i18n/core";
import { uiLocale } from "@/i18n/core";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Bell, Wallet } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { useTradingState } from "@/hooks/useTradingState";
import { useLivePrices } from "@/hooks/useLivePrices";
import { useOnboarding } from "@/hooks/useOnboarding";
import { listNotifications } from "@/lib/account-fns";
import { formatMoney, formatPrice, getInstrument, positionPnl, requiredMargin } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/tableau-bord")({
  head: () => ({ meta: [{ title: t("Tableau de bord · Fintex Capital") }] }),
  component: DashboardPage,
});

const SEVERITY = { info: "info", success: "up", warning: "warn", critical: "down" };

const ACTIONS = [
  { to: "/terminal", label: "Ouvrir le terminal", hint: "Passer un ordre" },
  { to: "/gestion-fonds", label: "Déposer des fonds", hint: "Dès 200 $" },
  { to: "/verification-kyc", label: "Vérification KYC", hint: "Débloquer les retraits" },
  { to: "/analyse-performance", label: "Analyse", hint: "Performance détaillée" },
];

function DashboardPage() {
  const { user } = useAuth();
  const { account, open, closed, loading } = useTradingState();
  const { state: onboarding } = useOnboarding();
  const [notifications, setNotifications] = useState([]);
  const [today, setToday] = useState("");

  const symbols = useMemo(() => open.map((position) => position.symbol), [open]);
  const prices = useLivePrices(symbols);

  useEffect(() => {
    listNotifications()
      .then((rows) => setNotifications(rows.slice(0, 5)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setToday(new Date().toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" }));
  }, []);

  const balance = account?.balance ?? 0;
  const floating = open.reduce((sum, position) => sum + positionPnl(position, prices[position.symbol] ?? position.entry_price), 0);
  const usedMargin = open.reduce(
    (sum, position) => sum + requiredMargin(position.symbol, position.lots, prices[position.symbol] ?? position.entry_price),
    0
  );
  const equity = balance + floating;
  const realized = closed.reduce((sum, position) => sum + (position.pnl ?? 0), 0);
  const unread = notifications.filter((item) => !item.read).length;

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow={today || "Tableau de bord"}
        title={`Bonjour ${user?.full_name?.split(" ")[0] || ""}`.trim()}
        subtitle="Synthèse de votre compte, de vos positions ouvertes et de vos alertes."
        actions={
          <Link to="/centre-notifications" className="relative border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted hover:text-ui-strong">
            <Bell className="mr-1 inline h-3 w-3" />
            Notifications{unread > 0 ? ` · ${unread}` : ""}
          </Link>
        }
      />

      {onboarding && onboarding.nextStep !== "complete" && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#C8A96A]/40 bg-[#C8A96A]/10 px-4 py-2.5">
          <p className="text-[11px] text-[#8A6A1F] dark:text-[#E8D8B0]">
            Votre compte n'est pas encore activé : finalisez votre dossier pour négocier.
          </p>
          <Link to="/onboarding" className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#C8A96A]">
            Continuer <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Solde" value={`$${formatMoney(balance)}`} hint="Trésorerie disponible" />
        <StatCard
          label="Fonds propres"
          value={`$${formatMoney(equity)}`}
          tone={floating >= 0 ? "up" : "down"}
          hint={`Flottant ${floating >= 0 ? "+" : "−"}$${formatMoney(Math.abs(floating))}`}
        />
        <StatCard label="Positions ouvertes" value={open.length} hint={`Marge $${formatMoney(usedMargin)}`} />
        <StatCard label="Résultat réalisé" value={`${realized >= 0 ? "+" : "−"}$${formatMoney(Math.abs(realized))}`} tone={realized >= 0 ? "up" : "down"} hint="Depuis l'ouverture" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Positions actives" subtitle={`${open.length} position(s)`} bodyClassName="">
          {loading ? (
            <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Chargement…</p>
          ) : open.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[11.5px] text-ui-subtle">Aucune position ouverte.</p>
              <Link to="/terminal" className="mt-2 inline-block text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#10B981]">
                Ouvrir le terminal →
              </Link>
            </div>
          ) : (
            open.map((position) => {
              const instrument = getInstrument(position.symbol);
              const price = prices[position.symbol] ?? position.entry_price;
              const pnl = positionPnl(position, price);
              return (
                <div key={position.id} className="flex items-center justify-between gap-2 border-b border-ui-line/70 px-4 py-2.5 last:border-0">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[11.5px] font-semibold text-ui-strong">
                      {position.symbol}
                      <Badge tone={position.side === "buy" ? "up" : "down"}>
                        {position.side === "buy" ? "Achat" : "Vente"}
                      </Badge>
                      <span className="text-[9.5px] font-normal text-ui-subtle">{position.lots} lot(s)</span>
                    </p>
                    <p className="tnum text-[9.5px] text-ui-subtle">
                      Entrée {formatPrice(position.entry_price, instrument?.digits ?? 2)} · {formatPrice(price, instrument?.digits ?? 2)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`tnum text-[11.5px] font-semibold ${pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                      {pnl >= 0 ? "+" : "−"}${formatMoney(Math.abs(pnl))}
                    </p>
                    <Link to="/details-position" search={{ id: position.id }} className="text-[9px] uppercase tracking-[0.1em] text-ui-subtle hover:text-ui-strong">
                      Détails
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </Panel>

        <div className="space-y-3">
          <Panel title="Notifications" subtitle={unread > 0 ? `${unread} non lue(s)` : "À jour"} bodyClassName="">
            {notifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Aucune notification.</p>
            ) : (
              notifications.map((item) => (
                <Link
                  key={item.id}
                  to={item.link || "/centre-notifications"}
                  className="block border-b border-ui-line/70 px-4 py-2.5 last:border-0 hover:bg-ui-panel"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className={`truncate text-[11px] font-semibold ${item.read ? "text-ui-muted" : "text-ui-strong"}`}>
                      {item.title}
                    </p>
                    <Badge tone={SEVERITY[item.severity] ?? "neutral"}>{item.category}</Badge>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10px] text-ui-subtle">{item.message}</p>
                  <p className="mt-0.5 text-[9px] text-ui-faint">{formatDateTime(item.created_date)}</p>
                </Link>
              ))
            )}
          </Panel>

          <Panel title="Accès rapides" subtitle="Actions fréquentes">
            <div className="grid gap-1.5 sm:grid-cols-2">
              {ACTIONS.map((action) => (
                <Link
                  key={action.to}
                  to={action.to}
                  className="border border-ui-line px-3 py-2 transition-colors hover:border-[#10B981]/40 hover:bg-ui-panel"
                >
                  <p className="text-[11px] font-semibold text-ui-strong">{action.label}</p>
                  <p className="text-[9.5px] text-ui-subtle">{action.hint}</p>
                </Link>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <div className="mt-3">
        <Panel
          title="Dernières positions clôturées"
          subtitle="Résultats réalisés"
          bodyClassName=""
          actions={
            <Link to="/historique-positions" className="flex items-center gap-1 text-[10px] font-semibold text-[#10B981]">
              Historique <Wallet className="h-3 w-3" />
            </Link>
          }
        >
          {closed.length === 0 ? (
            <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Aucun trade clôturé pour le moment.</p>
          ) : (
            closed.slice(0, 5).map((position) => (
              <div key={position.id} className="flex items-center justify-between gap-2 border-b border-ui-line/70 px-4 py-2.5 last:border-0">
                <div>
                  <p className="text-[11.5px] font-semibold text-ui-strong">
                    {position.symbol} · {position.side === "buy" ? "Achat" : "Vente"} {position.lots}
                  </p>
                  <p className="text-[9.5px] text-ui-subtle">{formatDateTime(position.closed_at ?? position.updated_date)}</p>
                </div>
                <p className={`tnum text-[11.5px] font-semibold ${(position.pnl ?? 0) >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                  {(position.pnl ?? 0) >= 0 ? "+" : "−"}${formatMoney(Math.abs(position.pnl ?? 0))}
                </p>
              </div>
            ))
          )}
        </Panel>
      </div>
    </AppShell>
  );
}