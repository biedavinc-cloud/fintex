import { t } from "@/i18n/core";
import { uiLocale } from "@/i18n/core";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTradingState } from "@/hooks/useTradingState";
import { formatDayLabel } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, GhostButton } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/calendrier-economique")({
  head: () => ({ meta: [{ title: t("Calendrier économique · Fintex Capital") }] }),
  component: CalendarPage,
});

const TEMPLATE = [
  { day: 0, hour: 6, minute: 0, currency: "EUR", event: "Indice Sentix du sentiment des investisseurs", impact: "medium", forecast: "-12.4", previous: "-13.8" },
  { day: 0, hour: 14, minute: 0, currency: "USD", event: "Discours d'un membre du FOMC", impact: "medium", forecast: "—", previous: "—" },
  { day: 1, hour: 2, minute: 30, currency: "AUD", event: "Décision de taux de la RBA", impact: "high", forecast: "3.85%", previous: "3.85%" },
  { day: 1, hour: 9, minute: 0, currency: "EUR", event: "Production industrielle (Allemagne)", impact: "medium", forecast: "0.8%", previous: "-1.2%" },
  { day: 1, hour: 13, minute: 30, currency: "USD", event: "Balance commerciale", impact: "low", forecast: "-62.1B", previous: "-60.4B" },
  { day: 2, hour: 7, minute: 0, currency: "EUR", event: "PMI services zone euro (définitif)", impact: "medium", forecast: "51.4", previous: "51.4" },
  { day: 2, hour: 12, minute: 15, currency: "USD", event: "Enquête ADP sur l'emploi privé", impact: "high", forecast: "148K", previous: "132K" },
  { day: 2, hour: 14, minute: 30, currency: "USD", event: "Stocks hebdomadaires de pétrole brut (EIA)", impact: "high", forecast: "-1.8M", previous: "-2.4M" },
  { day: 2, hour: 18, minute: 0, currency: "USD", event: "Décision de taux de la Fed", impact: "high", forecast: "3.75%", previous: "3.75%" },
  { day: 3, hour: 7, minute: 30, currency: "GBP", event: "PIB mensuel (Royaume-Uni)", impact: "medium", forecast: "0.2%", previous: "0.1%" },
  { day: 3, hour: 11, minute: 45, currency: "EUR", event: "Décision de taux de la BCE", impact: "high", forecast: "2.00%", previous: "2.00%" },
  { day: 3, hour: 12, minute: 30, currency: "EUR", event: "Conférence de presse de la BCE", impact: "high", forecast: "—", previous: "—" },
  { day: 3, hour: 13, minute: 30, currency: "USD", event: "Demandes hebdomadaires d'allocations chômage", impact: "medium", forecast: "221K", previous: "218K" },
  { day: 4, hour: 1, minute: 30, currency: "CNY", event: "Balance commerciale (Chine)", impact: "medium", forecast: "72.4B", previous: "68.9B" },
  { day: 4, hour: 12, minute: 30, currency: "USD", event: "Rapport mensuel sur l'emploi non agricole (NFP)", impact: "high", forecast: "158K", previous: "142K" },
  { day: 4, hour: 14, minute: 0, currency: "USD", event: "Indice de confiance de l'Université du Michigan", impact: "medium", forecast: "68.4", previous: "67.9" },
  { day: 4, hour: 15, minute: 30, currency: "CAD", event: "Rapport sur l'emploi (Canada)", impact: "medium", forecast: "22K", previous: "18K" },
];

const IMPACTS = [
  { key: "all", label: "Tout" },
  { key: "high", label: "Élevé" },
  { key: "medium", label: "Moyen" },
  { key: "low", label: "Faible" },
];

function startOfWeek(date) {
  const copy = new Date(date);
  const offset = (copy.getUTCDay() + 6) % 7;
  copy.setUTCDate(copy.getUTCDate() - offset);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

function CalendarPage() {
  const { account } = useTradingState();
  const [weekOffset, setWeekOffset] = useState(0);
  const [impact, setImpact] = useState("all");
  const [today, setToday] = useState(null);

  useEffect(() => {
    setToday(new Date());
  }, []);

  const weekStart = useMemo(() => (today ? startOfWeek(today) : null), [today]);

  const events = useMemo(() => {
    if (!weekStart) return [];
    const base = new Date(weekStart);
    base.setUTCDate(base.getUTCDate() + weekOffset * 7);
    return TEMPLATE.map((item, index) => {
      const date = new Date(base);
      date.setUTCDate(date.getUTCDate() + item.day);
      date.setUTCHours(item.hour, item.minute, 0, 0);
      return { ...item, id: `${index}-${date.toISOString()}`, date };
    }).filter((event) => impact === "all" || event.impact === impact);
  }, [weekStart, weekOffset, impact]);

  const grouped = events.reduce((acc, event) => {
    const key = event.date.toISOString().slice(0, 10);
    if (!acc[key]) acc[key] = [];
    acc[key].push(event);
    return acc;
  }, {});

  const impactTone = { high: "down", medium: "warn", low: "neutral" };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Macro"
        title="Calendrier économique"
        subtitle="Annonces macroéconomiques clés susceptibles de faire bouger les marchés, heures affichées en GST."
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#1F2937] bg-[#111827] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <GhostButton className="px-2 py-1" onClick={() => setWeekOffset((value) => value - 1)} aria-label="Semaine précédente">
            <ChevronLeft className="h-3.5 w-3.5" />
          </GhostButton>
          <span className="min-w-[190px] text-center text-[11.5px] font-semibold text-[#F9FAFB]">
            {weekStart
              ? `${formatDayLabel(new Date(weekStart.getTime() + weekOffset * 7 * 86400000))}`
              : "Chargement…"}
          </span>
          <GhostButton className="px-2 py-1" onClick={() => setWeekOffset((value) => value + 1)} aria-label="Semaine suivante">
            <ChevronRight className="h-3.5 w-3.5" />
          </GhostButton>
          {weekOffset !== 0 && (
            <GhostButton className="px-2 py-1 text-[9.5px]" onClick={() => setWeekOffset(0)}>
              Cette semaine
            </GhostButton>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {IMPACTS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setImpact(item.key)}
              className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                impact === item.key
                  ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                  : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-3">
        {Object.keys(grouped).length === 0 ? (
          <Panel title="Aucun événement" bodyClassName="p-6">
            <p className="text-center text-[11.5px] text-[#6B7280]">Aucun événement pour ce filtre cette semaine.</p>
          </Panel>
        ) : (
          Object.entries(grouped).map(([day, dayEvents]) => (
            <Panel
              key={day}
              title={formatDayLabel(new Date(`${day}T00:00:00Z`))}
              subtitle={`${dayEvents.length} annonce(s)`}
              bodyClassName=""
            >
              {dayEvents.map((event) => (
                <div
                  key={event.id}
                  className="grid grid-cols-[64px_1fr] items-start gap-3 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0 md:grid-cols-[64px_56px_1fr_90px_120px] md:items-center"
                >
                  <span className="tnum text-[11px] font-semibold text-[#F9FAFB]">
                    {event.date.toLocaleTimeString(uiLocale(), { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span className="hidden text-[10px] font-bold uppercase tracking-[0.1em] text-[#9CA3AF] md:block">
                    {event.currency}
                  </span>
                  <div>
                    <p className="text-[11.5px] text-[#F9FAFB]">{event.event}</p>
                    <p className="mt-0.5 text-[9.5px] text-[#6B7280] md:hidden">
                      {event.currency} · prévision {event.forecast} · précédent {event.previous}
                    </p>
                  </div>
                  <div className="col-start-2 md:col-start-auto md:text-right">
                    <Badge tone={impactTone[event.impact]}>
                      {event.impact === "high" ? "Élevé" : event.impact === "medium" ? "Moyen" : "Faible"}
                    </Badge>
                  </div>
                  <div className="col-start-2 hidden text-right md:col-start-auto md:block">
                    <p className="tnum text-[10.5px] text-[#D1D5DB]">Prév. {event.forecast}</p>
                    <p className="tnum text-[9.5px] text-[#6B7280]">Préc. {event.previous}</p>
                  </div>
                </div>
              ))}
            </Panel>
          ))
        )}
      </div>
    </AppShell>
  );
}