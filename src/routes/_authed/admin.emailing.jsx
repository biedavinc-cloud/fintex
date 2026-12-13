import { t, uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Eye, Mail, Pause, Play, Send } from "lucide-react";
import { toast } from "@/lib/toast";
import { marketingLaunch, marketingOverview, marketingPreview, marketingSaveCampaign, marketingSendTest } from "@/lib/crm-fns";
import { Badge, GhostButton, PrimaryButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/emailing")({
  head: () => ({ meta: [{ title: t("Emailing · Back-office Fintex") }] }),
  component: Emailing,
});

const fmt = (value) => (value ? new Date(value).toLocaleString(uiLocale(), { dateStyle: "short", timeStyle: "short" }) : "—");

const TEMPLATES = {
  bonus: {
    name: "Bonus de bienvenue",
    segment: "unfunded",
    lang: "en",
    subject: "Your 50% welcome bonus is waiting",
    preheader: "Fund your account in crypto and receive a 50% bonus automatically.",
    eyebrow: "Welcome offer",
    title: "Boost your first deposit by 50%",
    body:
      "Your Fintex Capital account is ready. Make your first deposit and we add a welcome bonus automatically as soon as the payment is confirmed.\n\nDeposit in crypto (USDT) and receive **50%**, or **20%** with any other payment method. The bonus becomes withdrawable once the trading volume shown in your account is reached.",
    highlight_label: "Welcome bonus",
    highlight_value: "+50%",
    highlight_hint: "on USDT deposits · 20% on other methods",
    cta_label: "Make my first deposit",
    cta_url: "https://fintexcapital.vip/gestion-fonds",
  },
  demo: {
    name: "Relance compte démo",
    segment: "demo",
    lang: "en",
    subject: "Ready to trade for real?",
    preheader: "Your demo results, real market conditions.",
    eyebrow: "From demo to live",
    title: "You've practised. Now make it count.",
    body:
      "You have been trading on your $10,000 demo account under real market conditions. When you are ready, switch to your live account in one click from the account selector.\n\nYour first confirmed deposit receives an automatic welcome bonus.",
    cta_label: "Open my live account",
    cta_url: "https://fintexcapital.vip/gestion-fonds",
  },
  kyc: {
    name: "Relance KYC",
    segment: "kyc_pending",
    lang: "en",
    subject: "One step left to unlock withdrawals",
    preheader: "Verify your identity in 2 minutes.",
    eyebrow: "Account verification",
    title: "Verify your identity in 2 minutes",
    body:
      "Your account is almost ready. Upload a valid ID document (passport, national ID card, driving licence or residence permit) to unlock withdrawals.\n\nOur compliance desk reviews documents within 24 business hours. Your documents are encrypted and stored privately.",
    cta_label: "Verify my identity",
    cta_url: "https://fintexcapital.vip/verification-kyc",
  },
  reactivation: {
    name: "Réactivation",
    segment: "inactive",
    lang: "en",
    subject: "Markets moved. Did you?",
    preheader: "Gold, indices and crypto: here is what you missed.",
    eyebrow: "We miss you",
    title: "The markets haven't stopped moving",
    body:
      "It has been a while since your last visit. Spreads from 0.1 pip, leverage up to 1:400 and more than 60 instruments are waiting for you, with the AI analyst to help you read the market.\n\nPick up where you left off, on the web or on your phone.",
    cta_label: "Open the platform",
    cta_url: "https://fintexcapital.vip/terminal",
  },
  analyst: {
    name: "Lancement Analyste IA",
    segment: "all",
    lang: "en",
    subject: "New: your AI market analyst",
    preheader: "Bias, key levels and scenarios on 60+ instruments, from live data.",
    eyebrow: "New feature",
    title: "Meet your AI market analyst",
    body:
      "Pick an instrument and a timeframe: our AI analyst reads the latest candles and indicators (moving averages, RSI, MACD, ATR) and gives you a market bias, key support and resistance levels, scenarios and a trade idea with stop-loss and take-profit.\n\nAvailable now in your client area, on every instrument.",
    highlight_label: "Instruments covered",
    highlight_value: "60+",
    highlight_hint: "Forex, indices, metals, energies, crypto, US stocks",
    cta_label: "Try the AI analyst",
    cta_url: "https://fintexcapital.vip/analyste-ia",
  },
  blank: { name: "", segment: "all", lang: "en", subject: "", preheader: "", eyebrow: "", title: "", body: "", cta_label: "", cta_url: "" },
};

function Emailing() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(TEMPLATES.bonus);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => setData(await marketingOverview().catch((err) => ({ error: err?.message }))), []);
  useEffect(() => {
    load();
  }, [load]);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const payload = () => Object.fromEntries(Object.entries(form).filter(([, value]) => value !== "" && value !== undefined));

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(err?.message || "Action impossible");
    } finally {
      setBusy("");
    }
  };

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Marketing</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-ui-strong">Emailing</h1>
      <p className="mt-1 max-w-[760px] text-[11.5px] text-ui-muted">
        Campagnes aux couleurs Fintex Capital, envoyées par lots à un segment de clients, avec lien de désabonnement en un clic. Les e-mails de
        service (codes OTP, paiements, KYC, bonus) partent automatiquement avec le même design.
      </p>
      {data && !data.emailEnabled && (
        <p className="mt-3 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2 text-[11px] text-ui-body">
          L'envoi d'e-mails n'est pas encore configuré : ajoutez le binding Cloudflare Email (EMAIL) ou la clé RESEND_API_KEY, et MAIL_FROM
          (ex. no-reply@fintexcapital.vip). Vous pouvez préparer et prévisualiser vos campagnes en attendant.
        </p>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="border border-ui-line bg-ui-panel px-4 py-4">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(TEMPLATES).map(([key, template]) => (
              <GhostButton key={key} onClick={() => setForm({ ...template, name: template.name || "Nouvelle campagne" })}>
                {key === "blank" ? "Vierge" : template.name}
              </GhostButton>
            ))}
          </div>
          <div className="mt-3 grid gap-2.5 md:grid-cols-2">
            <TextField label="Nom interne" value={form.name} onChange={set("name")} />
            <SelectField label="Segment" value={form.segment} onChange={set("segment")}>
              {(data?.segments ?? []).map((segment) => (
                <option key={segment.key} value={segment.key}>
                  {segment.label} ({segment.size})
                </option>
              ))}
            </SelectField>
            <SelectField label="Langue de la campagne" value={form.lang} onChange={set("lang")}>
              <option value="en">English</option>
              <option value="fr">Français</option>
            </SelectField>
            <TextField label="Bandeau (eyebrow)" value={form.eyebrow ?? ""} onChange={set("eyebrow")} />
            <TextField label="Objet" value={form.subject} onChange={set("subject")} className="md:col-span-2" />
            <TextField label="Pré-en-tête (aperçu boîte de réception)" value={form.preheader ?? ""} onChange={set("preheader")} className="md:col-span-2" />
            <TextField label="Titre" value={form.title ?? ""} onChange={set("title")} className="md:col-span-2" />
            <TextAreaField label="Texte (paragraphes séparés par une ligne vide, **gras**)" rows={7} value={form.body} onChange={set("body")} className="md:col-span-2" />
            <TextField label="Encadré · libellé" value={form.highlight_label ?? ""} onChange={set("highlight_label")} />
            <TextField label="Encadré · valeur" value={form.highlight_value ?? ""} onChange={set("highlight_value")} />
            <TextField label="Encadré · précision" value={form.highlight_hint ?? ""} onChange={set("highlight_hint")} className="md:col-span-2" />
            <TextField label="Bouton · libellé" value={form.cta_label ?? ""} onChange={set("cta_label")} />
            <TextField label="Bouton · lien" value={form.cta_url ?? ""} onChange={set("cta_url")} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <GhostButton
              disabled={busy === "preview"}
              onClick={() => run("preview", async () => setPreview(await marketingPreview({ data: payload() })))}
            >
              <Eye className="mr-1 inline h-3.5 w-3.5" /> Aperçu
            </GhostButton>
            <GhostButton
              disabled={busy === "test"}
              onClick={() =>
                run("test", async () => {
                  const { to } = await marketingSendTest({ data: payload() });
                  toast.success(`E-mail de test envoyé à ${to}`);
                })
              }
            >
              <Mail className="mr-1 inline h-3.5 w-3.5" /> M'envoyer un test
            </GhostButton>
            <PrimaryButton
              disabled={busy === "save"}
              onClick={() =>
                run("save", async () => {
                  const saved = await marketingSaveCampaign({ data: payload() });
                  setForm({ ...form, id: saved.id });
                  toast.success("Campagne enregistrée (brouillon)");
                  load();
                })
              }
            >
              Enregistrer le brouillon
            </PrimaryButton>
          </div>
        </div>

        <div className="border border-ui-line bg-ui-panel">
          <p className="border-b border-ui-line px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Aperçu</p>
          {preview ? (
            <iframe title="Aperçu" sandbox="" srcDoc={preview.html} className="h-[720px] w-full bg-white" />
          ) : (
            <p className="px-4 py-10 text-center text-[11px] text-ui-subtle">Cliquez sur « Aperçu » pour voir l'e-mail tel que vos clients le recevront.</p>
          )}
        </div>
      </div>

      <div className="mt-4 border border-ui-line bg-ui-panel">
        <p className="border-b border-ui-line px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Campagnes</p>
        {(data?.campaigns ?? []).length === 0 && <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Aucune campagne.</p>}
        {(data?.campaigns ?? []).map((campaign) => (
          <div key={campaign.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-line px-4 py-2.5 last:border-0">
            <div>
              <p className="text-[12px] font-semibold text-ui-strong">
                {campaign.name} <Badge tone={campaign.status === "sent" ? "up" : campaign.status === "sending" ? "info" : "neutral"}>{campaign.status}</Badge>
              </p>
              <p className="text-[10.5px] text-ui-subtle">
                {campaign.subject} · segment {campaign.segment} · {campaign.sent_count ?? 0} envoyés · {campaign.failed_count ?? 0} échecs · créée {fmt(campaign.created_date)}
                {campaign.finished_at ? ` · terminée ${fmt(campaign.finished_at)}` : ""}
              </p>
            </div>
            <div className="flex gap-1.5">
              {campaign.status === "draft" && <GhostButton onClick={() => setForm({ ...TEMPLATES.blank, ...campaign })}>Modifier</GhostButton>}
              {["draft", "paused"].includes(campaign.status) && (
                <PrimaryButton
                  onClick={() =>
                    run(`send:${campaign.id}`, async () => {
                      await marketingLaunch({ data: { id: campaign.id, action: "send" } });
                      toast.success("Envoi lancé : les e-mails partent par lots.");
                      load();
                    })
                  }
                >
                  <Send className="mr-1 inline h-3 w-3" /> {campaign.status === "paused" ? "Reprendre" : "Envoyer"}
                </PrimaryButton>
              )}
              {campaign.status === "sending" && (
                <GhostButton onClick={() => run(`pause:${campaign.id}`, async () => (await marketingLaunch({ data: { id: campaign.id, action: "pause" } }), load()))}>
                  <Pause className="mr-1 inline h-3 w-3" /> Pause
                </GhostButton>
              )}
              {campaign.status === "paused" && (
                <GhostButton onClick={() => run(`cancel:${campaign.id}`, async () => (await marketingLaunch({ data: { id: campaign.id, action: "cancel" } }), load()))}>
                  <Play className="mr-1 inline h-3 w-3 rotate-90" /> Annuler
                </GhostButton>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
