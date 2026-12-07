import { t } from "@/i18n/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { db } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import { INSTRUMENTS, formatPrice, getInstrument } from "@/lib/instruments";
import { useLivePrices } from "@/hooks/useLivePrices";
import { useTradingState } from "@/hooks/useTradingState";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/alertes-trading")({
  validateSearch: (search) => ({ symbol: typeof search.symbol === "string" ? search.symbol : undefined }),
  head: () => ({ meta: [{ title: t("Alertes & notifications · Fintex Capital") }] }),
  component: AlertsPage,
});

function AlertsPage() {
  const { symbol: requested } = Route.useSearch();
  const { user } = useAuth();
  const { account } = useTradingState();
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formSymbol, setFormSymbol] = useState(requested && getInstrument(requested) ? requested : "XAU/USD");
  const [direction, setDirection] = useState("above");
  const [target, setTarget] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const triggered = useRef(new Set());

  const watchSymbols = useMemo(() => {
    const set = new Set(alerts.filter((alert) => alert.status === "active").map((alert) => alert.symbol));
    set.add(formSymbol);
    return Array.from(set);
  }, [alerts, formSymbol]);

  const prices = useLivePrices(watchSymbols);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const rows = await db.entities.PriceAlert.filter(
      { created_by_id: user.id },
      { sort: "-created_date", limit: 100 }
    );
    setAlerts(Array.isArray(rows) ? rows : rows.items ?? []);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    load().catch(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    if (requested && getInstrument(requested)) setFormSymbol(requested);
  }, [requested]);

  useEffect(() => {
    const price = prices[formSymbol];
    if (!price) return;
    const digits = getInstrument(formSymbol)?.digits ?? 2;
    const offset = direction === "above" ? 1.005 : 0.995;
    setTarget((prev) => (prev ? prev : String(Number((price * offset).toFixed(digits)))));
  }, [formSymbol, prices, direction]);

  useEffect(() => {
    alerts
      .filter((alert) => alert.status === "active")
      .forEach(async (alert) => {
        const price = prices[alert.symbol];
        if (!price || triggered.current.has(alert.id)) return;
        const hit = alert.direction === "above" ? price >= alert.target_price : price <= alert.target_price;
        if (!hit) return;
        triggered.current.add(alert.id);
        const stamp = new Date().toISOString();
        try {
          await db.entities.PriceAlert.update(alert.id, {
            status: "triggered",
            triggered_at: stamp,
            triggered_price: price,
          });
          setAlerts((prev) =>
            prev.map((item) =>
              item.id === alert.id
                ? { ...item, status: "triggered", triggered_at: stamp, triggered_price: price }
                : item
            )
          );
          toast.success(
            `Alerte déclenchée · ${alert.symbol} ${alert.direction === "above" ? "≥" : "≤"} ${alert.target_price}`
          );
        } catch (error) {
          triggered.current.delete(alert.id);
        }
      });
  }, [alerts, prices]);

  const createAlert = async () => {
    const value = Number(target);
    if (!value || value <= 0) {
      toast.error("Renseignez un prix cible valide");
      return;
    }
    setBusy(true);
    try {
      await db.entities.PriceAlert.create({
        symbol: formSymbol,
        direction,
        target_price: value,
        status: "active",
        note: note.trim() || undefined,
      });
      setNote("");
      await load();
      toast.success(`Alerte créée sur ${formSymbol}`);
    } catch (error) {
      toast.error(error?.message || "Création impossible");
    } finally {
      setBusy(false);
    }
  };

  const cancelAlert = async (alert) => {
    await db.entities.PriceAlert.update(alert.id, { status: "cancelled" });
    setAlerts((prev) => prev.map((item) => (item.id === alert.id ? { ...item, status: "cancelled" } : item)));
  };

  const deleteAlert = async (alert) => {
    await db.entities.PriceAlert.delete(alert.id);
    setAlerts((prev) => prev.filter((item) => item.id !== alert.id));
  };

  const active = alerts.filter((alert) => alert.status === "active");
  const history = alerts.filter((alert) => alert.status !== "active");
  const currentPrice = prices[formSymbol] ?? getInstrument(formSymbol)?.price ?? 0;
  const digits = getInstrument(formSymbol)?.digits ?? 2;

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Surveillance"
        title="Alertes & notifications"
        subtitle="Soyez notifié dès qu'un instrument franchit votre prix cible. Les alertes se déclenchent en temps réel."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Alertes actives" value={active.length} tone="up" />
        <StatCard label="Déclenchées" value={alerts.filter((alert) => alert.status === "triggered").length} />
        <StatCard label="Annulées" value={alerts.filter((alert) => alert.status === "cancelled").length} />
        <StatCard label={`${formSymbol} actuel`} value={formatPrice(currentPrice, digits)} hint="Prix de référence" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[0.9fr_1.1fr]">
        <Panel title="Créer une alerte" subtitle="Prix au-dessus ou en dessous du marché">
          <div className="space-y-3">
            <SelectField label="Instrument" value={formSymbol} onChange={(event) => { setFormSymbol(event.target.value); setTarget(""); }}>
              {INSTRUMENTS.map((inst) => (
                <option key={inst.symbol} value={inst.symbol}>
                  {inst.symbol} · {inst.name}
                </option>
              ))}
            </SelectField>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection("above")}
                className={`border py-2 text-[10.5px] font-bold uppercase tracking-[0.1em] ${
                  direction === "above"
                    ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]"
                    : "border-[#1F2937] text-[#9CA3AF]"
                }`}
              >
                Au-dessus
              </button>
              <button
                type="button"
                onClick={() => setDirection("below")}
                className={`border py-2 text-[10.5px] font-bold uppercase tracking-[0.1em] ${
                  direction === "below"
                    ? "border-[#EF4444]/60 bg-[#EF4444]/10 text-[#EF4444]"
                    : "border-[#1F2937] text-[#9CA3AF]"
                }`}
              >
                En dessous
              </button>
            </div>
            <TextField
              label="Prix cible"
              type="number"
              step="any"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              hint={`Prix actuel : ${formatPrice(currentPrice, digits)}`}
            />
            <TextField
              label="Note (optionnel)"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ex. cassure de résistance"
            />
            <PrimaryButton className="w-full" disabled={busy} onClick={createAlert}>
              {busy ? "Création…" : "Créer l'alerte"}
            </PrimaryButton>
          </div>
        </Panel>

        <Panel title="Alertes actives" subtitle={`${active.length} surveillance(s)`} bodyClassName="">
          {loading ? (
            <p className="px-4 py-8 text-center text-[11px] text-[#6B7280]">Chargement…</p>
          ) : active.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucune alerte active.</p>
          ) : (
            active.map((alert) => {
              const inst = getInstrument(alert.symbol);
              const price = prices[alert.symbol] ?? inst?.price ?? 0;
              const distance = price ? ((alert.target_price - price) / price) * 100 : 0;
              return (
                <div key={alert.id} className="border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11.5px] font-semibold text-[#F9FAFB]">
                        {alert.symbol}{" "}
                        <span className={alert.direction === "above" ? "text-[#10B981]" : "text-[#EF4444]"}>
                          {alert.direction === "above" ? "≥" : "≤"} {formatPrice(alert.target_price, inst?.digits ?? 2)}
                        </span>
                      </p>
                      <p className="text-[9.5px] text-[#6B7280]">
                        Actuel {formatPrice(price, inst?.digits ?? 2)} · écart {distance.toFixed(2)}%
                        {alert.note ? ` · ${alert.note}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <GhostButton className="px-2 py-1 text-[9px]" onClick={() => cancelAlert(alert)}>
                        Annuler
                      </GhostButton>
                      <button
                        type="button"
                        onClick={() => deleteAlert(alert)}
                        className="border border-[#1F2937] px-2 py-1 text-[9px] font-semibold uppercase text-[#9CA3AF] hover:text-[#EF4444]"
                      >
                        Suppr.
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Historique des notifications" subtitle={`${history.length} notification(s)`} bodyClassName="">
          {history.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucune notification pour l'instant.</p>
          ) : (
            history.map((alert) => (
              <div key={alert.id} className="flex items-center justify-between gap-3 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                <div>
                  <p className="text-[11.5px] font-semibold text-[#F9FAFB]">
                    {alert.symbol} {alert.direction === "above" ? "≥" : "≤"} {alert.target_price}
                  </p>
                  <p className="text-[9.5px] text-[#6B7280]">
                    {alert.status === "triggered"
                      ? `Déclenchée à ${formatPrice(alert.triggered_price ?? 0, getInstrument(alert.symbol)?.digits ?? 2)} · ${formatDateTime(alert.triggered_at)}`
                      : "Alerte annulée"}
                  </p>
                </div>
                <Badge tone={alert.status === "triggered" ? "up" : "neutral"}>
                  {alert.status === "triggered" ? "Déclenchée" : "Annulée"}
                </Badge>
              </div>
            ))
          )}
        </Panel>
      </div>
    </AppShell>
  );
}