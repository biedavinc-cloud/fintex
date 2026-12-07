import { t } from "@/i18n/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Loader2, Mail, Send } from "lucide-react";
import { db } from "@/api/client";
import { adminReplySupportTicket } from "@/lib/admin-fns";

export const Route = createFileRoute("/_authed/admin/support-tickets")({
  head: () => ({ meta: [{ title: t("Support · Back-office Fintex") }] }),
  component: SupportTicketsPage,
});

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

const FILTERS = [
  { key: "open", label: "Ouverts" },
  { key: "answered", label: "Répondus" },
  { key: "closed", label: "Fermés" },
  { key: "all", label: "Tous" },
];

const STATUS_TONE = {
  open: "border-[#C8A96A]/40 text-[#C8A96A]",
  answered: "border-[#38BDF8]/40 text-[#38BDF8]",
  closed: "border-[#1F2937] text-[#6B7280]",
};

const PRIORITY_TONE = { high: "text-[#EF4444]", normal: "text-[#9CA3AF]", low: "text-[#6B7280]" };

function SupportTicketsPage() {
  const [tickets, setTickets] = useState([]);
  const [users, setUsers] = useState([]);
  const [filter, setFilter] = useState("open");
  const [selectedId, setSelectedId] = useState(null);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [rows, people] = await Promise.all([
      db.entities.SupportTicket.list("-created_date", 200),
      db.entities.User.list(),
    ]);
    const list = asList(rows);
    setTickets(list);
    setUsers(asList(people));
    setSelectedId((current) => current ?? list.find((row) => row.status === "open")?.id ?? list[0]?.id ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch(() => setLoading(false));
  }, [load]);

  const emailOf = useMemo(() => {
    const map = new Map(users.map((user) => [user.id, user.email]));
    return (id) => map.get(id) ?? "—";
  }, [users]);

  const visible = useMemo(
    () => (filter === "all" ? tickets : tickets.filter((ticket) => ticket.status === filter)),
    [tickets, filter]
  );
  const selected = tickets.find((ticket) => ticket.id === selectedId) ?? null;
  const openCount = tickets.filter((ticket) => ticket.status === "open").length;

  const send = async (status) => {
    if (!selected) return;
    if (reply.trim().length < 2) {
      toast.error("Écrivez une réponse avant d'envoyer.");
      return;
    }
    setBusy(status);
    try {
      await adminReplySupportTicket({ data: { ticketId: selected.id, reply: reply.trim(), status } });
      toast.success(status === "closed" ? "Ticket fermé" : "Réponse envoyée");
      setReply("");
      await load();
    } catch (error) {
      toast.error(error?.message || "Envoi impossible");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Support</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Tickets clients</h1>
      <p className="mt-1 max-w-[640px] text-[11px] leading-relaxed text-[#9CA3AF]">
        {openCount} ticket{openCount === 1 ? "" : "s"} en attente de réponse. La réponse est notifiée au client dans son
        centre de notifications.
      </p>

      {loading ? (
        <div className="grid place-items-center py-20">
          <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
        </div>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1.05fr_1fr]">
          <section className="border border-[#1F2937] bg-[#111827]">
            <div className="flex items-center gap-1 border-b border-[#1F2937] px-2 py-2">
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
            </div>
            <div className="max-h-[540px] divide-y divide-[#1F2937] overflow-y-auto">
              {visible.length === 0 && (
                <p className="px-4 py-10 text-center text-[11px] text-[#6B7280]">Aucun ticket dans ce filtre.</p>
              )}
              {visible.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(ticket.id);
                    setReply("");
                  }}
                  className={`block w-full px-4 py-3 text-left transition-colors ${
                    ticket.id === selectedId ? "bg-[#182234]" : "hover:bg-[#151E2D]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[12px] font-semibold text-[#F9FAFB]">{ticket.subject}</p>
                    <span className={`shrink-0 border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] ${STATUS_TONE[ticket.status] ?? STATUS_TONE.open}`}>
                      {ticket.status}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-[#6B7280]">
                    {emailOf(ticket.created_by_id)} · {ticket.category} ·{" "}
                    <span className={PRIORITY_TONE[ticket.priority] ?? PRIORITY_TONE.normal}>{ticket.priority}</span>
                  </p>
                  <p className="mt-1 line-clamp-1 text-[10.5px] text-[#9CA3AF]">{ticket.message}</p>
                </button>
              ))}
            </div>
          </section>

          <section className="border border-[#1F2937] bg-[#111827]">
            {!selected ? (
              <p className="px-4 py-16 text-center text-[11px] text-[#6B7280]">Sélectionnez un ticket.</p>
            ) : (
              <div className="flex h-full flex-col">
                <div className="border-b border-[#1F2937] px-4 py-3">
                  <h2 className="text-[13px] font-semibold text-[#F9FAFB]">{selected.subject}</h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#6B7280]">
                    <Mail className="h-3 w-3" /> {emailOf(selected.created_by_id)} · {selected.category}
                  </p>
                </div>

                <div className="flex-1 space-y-3 px-4 py-3">
                  <div className="border border-[#1F2937] bg-[#0B111C] px-3 py-2">
                    <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">Message du client</p>
                    <p className="mt-1 whitespace-pre-wrap text-[11.5px] leading-relaxed text-[#D1D5DB]">{selected.message}</p>
                  </div>

                  {selected.reply && (
                    <div className="border border-[#10B981]/30 bg-[#10B981]/5 px-3 py-2">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#10B981]">Réponse envoyée</p>
                      <p className="mt-1 whitespace-pre-wrap text-[11.5px] leading-relaxed text-[#D1D5DB]">{selected.reply}</p>
                    </div>
                  )}

                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                      Votre réponse
                    </span>
                    <textarea
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      rows={5}
                      placeholder="Réponse envoyée au client…"
                      className="w-full border border-[#1F2937] bg-[#0B111C] px-3 py-2 text-[12px] text-[#F9FAFB] placeholder:text-[#6B7280] focus:border-[#10B981]/60 focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-2 border-t border-[#1F2937] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => send("answered")}
                    disabled={Boolean(busy)}
                    className="flex items-center gap-1.5 bg-[#10B981] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#04140D] disabled:opacity-50"
                  >
                    {busy === "answered" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                    Envoyer
                  </button>
                  <button
                    type="button"
                    onClick={() => send("closed")}
                    disabled={Boolean(busy)}
                    className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
                  >
                    {busy === "closed" ? "Fermeture…" : "Répondre et fermer"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}