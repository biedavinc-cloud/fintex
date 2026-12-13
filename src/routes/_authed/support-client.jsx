import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { db } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import { useTradingState } from "@/hooks/useTradingState";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge, PrimaryButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useContact } from "@/hooks/useContact";

export const Route = createFileRoute("/_authed/support-client")({
  head: () => ({ meta: [{ title: t("Support client · Fintex Capital") }] }),
  component: SupportPage,
});

const CATEGORIES = ["Compte", "Dépôt / Retrait", "Plateforme", "Vérification", "Trading", "Autre"];
const FAQS = [
  {
    q: "Comment passer un ordre sur le terminal ?",
    a: "Ouvrez le terminal, choisissez un instrument dans la liste de surveillance, définissez le volume en lots puis cliquez sur Acheter (au prix ask) ou Vendre (au prix bid). La marge requise est affichée avant l'exécution.",
  },
  {
    q: "Qu'est-ce que le spread et comment est-il appliqué ?",
    a: "Le spread est l'écart entre le prix d'achat (ask) et le prix de vente (bid). Vous entrez au ask en achat et au bid en vente, puis vous sortez au prix opposé : c'est le coût réel de chaque trade CFD.",
  },
  {
    q: "Comment fonctionnent le stop-loss et le take-profit ?",
    a: "Vous définissez un prix de clôture automatique dans la page Gestion des risques ou dans le détail d'une position. Dès que le marché atteint ce niveau, la position est clôturée et le résultat est crédité ou débité du solde.",
  },
  {
    q: "Quel est le volume minimum d'un ordre ?",
    a: "Le volume minimum est de 0,01 lot. La valeur du pip dépend de l'instrument et est indiquée dans le ticket d'ordre ainsi que dans la fiche de la position.",
  },
  {
    q: "Comment sont calculés les retraits ?",
    a: "Un retrait ne peut pas dépasser le solde disponible. Le montant minimum est fixé par le desk (affiché dans Gestion des fonds). Les positions ouvertes immobilisent une marge qui n'est pas retirable tant qu'elles restent ouvertes.",
  },
  {
    q: "Les prix affichés sont-ils réels ?",
    a: "Oui. Les cotations proviennent de flux de marché en direct : Binance et Kraken pour la crypto, Kraken et Yahoo Finance pour le Forex (les paires croisées sont calculées à partir des majeures), gold-api pour les métaux et Yahoo Finance pour les actions US pendant la séance de New York. Les indices et l'énergie sont affichés en différé tant qu'un flux temps réel (OANDA) n'est pas branché. Le spread de votre niveau de compte s'ajoute au prix du marché. Un ordre au marché est refusé si le marché est fermé.",
  },
];

function SupportPage() {
  const contact = useContact();
  const { user } = useAuth();
  const { account } = useTradingState();
  const [tickets, setTickets] = useState([]);
  const [form, setForm] = useState({ subject: "", category: CATEGORIES[0], priority: "normal", message: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const rows = await db.entities.SupportTicket.filter(
      { created_by_id: user.id },
      { sort: "-created_date", limit: 50 }
    );
    setTickets(Array.isArray(rows) ? rows : rows.items ?? []);
  }, [user?.id]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const submit = async () => {
    if (form.subject.trim().length < 3 || form.message.trim().length < 10) {
      toast.error("Renseignez un sujet et un message d'au moins 10 caractères");
      return;
    }
    setBusy(true);
    try {
      await db.entities.SupportTicket.create({
        subject: form.subject.trim(),
        category: form.category,
        priority: form.priority,
        message: form.message.trim(),
        status: "open",
      });
      setForm({ subject: "", category: CATEGORIES[0], priority: "normal", message: "" });
      await load();
      toast.success("Ticket envoyé · réponse sous 24 h ouvrées");
    } catch (error) {
      toast.error(error?.message || "Envoi impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Aide"
        title="Support client"
        subtitle="Ouvrez un ticket auprès du desk de Limassol et consultez les réponses aux questions les plus fréquentes."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Tickets ouverts" value={tickets.filter((t) => t.status === "open").length} />
        <StatCard label="Réponses reçues" value={tickets.filter((t) => t.status === "answered").length} />
        <StatCard label="Desk" value="24 h" hint="Réponse sous 24 h ouvrées" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_1fr]">
        <Panel title="Nouveau ticket" subtitle="Décrivez votre demande">
          <div className="space-y-3">
            <TextField
              label="Sujet"
              value={form.subject}
              onChange={(event) => setForm({ ...form, subject: event.target.value })}
              placeholder="Ex. Vérification du compte bloquée"
            />
            <div className="grid grid-cols-2 gap-2">
              <SelectField
                label="Catégorie"
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Priorité"
                value={form.priority}
                onChange={(event) => setForm({ ...form, priority: event.target.value })}
              >
                <option value="low">Basse</option>
                <option value="normal">Normale</option>
                <option value="high">Haute</option>
              </SelectField>
            </div>
            <TextAreaField
              label="Message"
              value={form.message}
              onChange={(event) => setForm({ ...form, message: event.target.value })}
              placeholder="Décrivez précisément votre problème, l'instrument concerné et l'heure de l'incident."
            />
            <PrimaryButton className="w-full" disabled={busy} onClick={submit}>
              {busy ? "Envoi…" : "Envoyer le ticket"}
            </PrimaryButton>
            <p className="text-[10px] text-ui-subtle">
              {contact.support_hours} · {contact.support_email}
            </p>
          </div>
        </Panel>

        <Panel title="Mes tickets" subtitle={`${tickets.length} ticket(s)`} bodyClassName="">
          {tickets.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-ui-subtle">Aucun ticket pour l'instant.</p>
          ) : (
            tickets.map((ticket) => (
              <div key={ticket.id} className="border-b border-ui-line/70 px-4 py-3 last:border-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11.5px] font-semibold text-ui-strong">{ticket.subject}</p>
                    <p className="text-[9.5px] text-ui-subtle">
                      {ticket.category} · {formatDateTime(ticket.created_date)}
                    </p>
                  </div>
                  <Badge tone={ticket.status === "answered" ? "up" : ticket.status === "closed" ? "neutral" : "info"}>
                    {ticket.status === "answered" ? "Répondu" : ticket.status === "closed" ? "Clôturé" : "Ouvert"}
                  </Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-relaxed text-ui-muted">{ticket.message}</p>
                {ticket.reply && (
                  <p className="mt-2 border-l-2 border-[#10B981]/50 pl-2 text-[10.5px] leading-relaxed text-ui-body">
                    {ticket.reply}
                  </p>
                )}
              </div>
            ))
          )}
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Foire aux questions" subtitle="Trading CFD et fonctionnement de la plateforme">
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((faq, index) => (
              <AccordionItem key={faq.q} value={`faq-${index}`} className="border-ui-line">
                <AccordionTrigger className="py-3 text-left text-[12px] font-semibold text-ui-strong hover:no-underline">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="pb-3 text-[11.5px] leading-relaxed text-ui-muted">{faq.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Panel>
      </div>
    </AppShell>
  );
}