import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { db } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, PrimaryButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";
import { telHref, useContact, whatsappHref } from "@/hooks/useContact";

export const Route = createFileRoute("/_authed/contact-support")({
  head: () => ({ meta: [{ title: t("Contact support · Fintex Capital") }] }),
  component: ContactPage,
});

const CATEGORIES = ["Compte", "Dépôt / Retrait", "Plateforme", "Vérification", "Trading", "Autre"];
const PRIORITIES = [
  { value: "low", label: "Faible" },
  { value: "normal", label: "Normale" },
  { value: "high", label: "Urgente" },
];

const channelsFor = (contact) =>
  [
    { icon: Mail, label: "E-mail", value: contact.support_email, href: `mailto:${contact.support_email}` },
    contact.support_phone && { icon: Phone, label: "Téléphone", value: contact.support_phone, href: telHref(contact.support_phone) },
    contact.support_whatsapp && { icon: Phone, label: "WhatsApp", value: contact.support_whatsapp, href: whatsappHref(contact.support_whatsapp) },
    contact.support_hours && { icon: Clock, label: "Horaires", value: contact.support_hours },
    { icon: MapPin, label: "Bureau", value: `${contact.office_address} · licence CMA 20200000248` },
    { icon: MapPin, label: "Société", value: "Metaloft Technologies Ltd · Mutsamudu, Anjouan (Comores) · licence AOFA L15955/MT" },
  ].filter(Boolean);

function ContactPage() {
  const CHANNELS = channelsFor(useContact());
  const { user } = useAuth();
  const [form, setForm] = useState({ subject: "", category: CATEGORIES[0], priority: "normal", message: "" });
  const [tickets, setTickets] = useState([]);
  const [busy, setBusy] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!user?.id) return;
    const rows = await db.entities.SupportTicket.filter(
      { created_by_id: user.id },
      { sort: "-created_date", limit: 4 }
    );
    setTickets(Array.isArray(rows) ? rows : rows.items ?? []);
  }, [user?.id]);

  useEffect(() => {
    loadTickets().catch(() => {});
  }, [loadTickets]);

  const submit = async (event) => {
    event.preventDefault();
    if (form.subject.trim().length < 3 || form.message.trim().length < 10) {
      toast.error("Renseignez un objet et un message d'au moins 10 caractères");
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
      await loadTickets();
      toast.success("Ticket envoyé au desk support");
    } catch (error) {
      toast.error(error?.message || "Envoi impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow="Support"
        title="Contacter le desk"
        subtitle="Ouvrez un ticket : chaque demande est horodatée et suivie jusqu'à sa résolution."
        actions={
          <Link
            to="/support-client"
            className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted hover:text-ui-strong"
          >
            Mes tickets
          </Link>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <Panel title="Nouveau ticket" subtitle="Réponse sous 4 heures ouvrées">
          <form onSubmit={submit} className="space-y-3">
            <TextField
              label="Objet"
              value={form.subject}
              onChange={(event) => setForm({ ...form, subject: event.target.value })}
              placeholder="Ex. dépôt USDT non crédité"
              required
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Catégorie" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </SelectField>
              <SelectField label="Priorité" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
                {PRIORITIES.map((priority) => (
                  <option key={priority.value} value={priority.value}>{priority.label}</option>
                ))}
              </SelectField>
            </div>
            <TextAreaField
              label="Message"
              value={form.message}
              onChange={(event) => setForm({ ...form, message: event.target.value })}
              placeholder="Décrivez votre demande, avec la référence de l'opération concernée si applicable."
              required
            />
            <PrimaryButton type="submit" disabled={busy} className="w-full">
              {busy ? "Envoi…" : "Envoyer le ticket"}
            </PrimaryButton>
            <p className="text-[10px] leading-relaxed text-ui-subtle">
              Ne transmettez jamais vos identifiants ou votre mot de passe, même à un agent du support.
            </p>
          </form>
        </Panel>

        <div className="space-y-3">
          <Panel title="Canaux directs" subtitle="Desk clientèle">
            <div className="space-y-2.5">
              {CHANNELS.map((channel) => (
                <div key={channel.label} className="flex items-start gap-2.5 border-b border-ui-line/60 pb-2 last:border-0 last:pb-0">
                  <channel.icon className="mt-0.5 h-3.5 w-3.5 text-[#10B981]" />
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.14em] text-ui-subtle">{channel.label}</p>
                    {channel.href ? (<a href={channel.href} className="block text-[11.5px] text-ui-strong hover:text-[#10B981]">{channel.value}</a>) : (<p className="text-[11.5px] text-ui-strong">{channel.value}</p>)}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Derniers tickets" subtitle="Suivi de vos demandes" bodyClassName="">
            {tickets.length === 0 ? (
              <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Aucun ticket ouvert.</p>
            ) : (
              tickets.map((ticket) => (
                <div key={ticket.id} className="border-b border-ui-line/70 px-4 py-2.5 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[11.5px] font-semibold text-ui-strong">{ticket.subject}</p>
                    <Badge tone={ticket.status === "answered" ? "up" : ticket.status === "closed" ? "neutral" : "warn"}>
                      {ticket.status === "answered" ? "Répondu" : ticket.status === "closed" ? "Clos" : "Ouvert"}
                    </Badge>
                  </div>
                  <p className="text-[9.5px] text-ui-subtle">
                    {ticket.category} · {formatDateTime(ticket.created_date)}
                  </p>
                </div>
              ))
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}