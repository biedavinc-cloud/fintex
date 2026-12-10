import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { useAuth } from "@/lib/AuthContext";
import { saveTradingSettings } from "@/lib/account-fns";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/parametres-trading")({
  head: () => ({ meta: [{ title: t("Paramètres de trading · Fintex Capital") }] }),
  component: TradingSettingsPage,
});

const ASSETS = ["Forex", "Indices", "Metals", "Energies", "Crypto", "Stocks"];
const EXPERIENCE = ["Débutant", "Intermédiaire", "Avancé", "Professionnel"];

const TOGGLES = [
  { key: "notify_on_open", label: "Notification à l'ouverture d'une position", detail: "Un message est ajouté au centre de notifications." },
  { key: "notify_on_close", label: "Notification à la clôture", detail: "Résultat réalisé et prix de sortie." },
  { key: "confirm_orders", label: "Confirmation avant envoi d'un ordre", detail: "Une étape de validation supplémentaire dans le ticket." },
  { key: "notify_email", label: "E-mails du desk", detail: "Validations KYC, mouvements de fonds et annonces importantes." },
];

function TradingSettingsPage() {
  const { user, refresh } = useAuth();
  const [form, setForm] = useState({
    risk_per_trade: 1,
    max_daily_loss: 500,
    default_sl_pips: 30,
    default_tp_pips: 60,
    preferred_asset: "Forex",
    trading_experience: "Débutant",
    notify_on_open: true,
    notify_on_close: true,
    confirm_orders: false,
    notify_email: true,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    const read = (key, fallback) => user?.[key] ?? user?.data?.[key] ?? fallback;
    setForm({
      risk_per_trade: read("risk_per_trade", 1),
      max_daily_loss: read("max_daily_loss", 500),
      default_sl_pips: read("default_sl_pips", 30),
      default_tp_pips: read("default_tp_pips", 60),
      preferred_asset: read("preferred_asset", "Forex"),
      trading_experience: read("trading_experience", "Débutant"),
      notify_on_open: read("notify_on_open", true),
      notify_on_close: read("notify_on_close", true),
      confirm_orders: read("confirm_orders", false),
      notify_email: read("notify_email", true),
    });
  }, [user]);

  const set = (key) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const save = async () => {
    setBusy(true);
    try {
      await saveTradingSettings({
        data: {
          risk_per_trade: Number(form.risk_per_trade),
          max_daily_loss: Number(form.max_daily_loss),
          default_sl_pips: Number(form.default_sl_pips),
          default_tp_pips: Number(form.default_tp_pips),
          preferred_asset: form.preferred_asset,
          trading_experience: form.trading_experience,
          notify_on_open: form.notify_on_open,
          notify_on_close: form.notify_on_close,
          confirm_orders: form.confirm_orders,
          notify_email: form.notify_email,
        },
      });
      await refresh();
      toast.success("Paramètres de trading enregistrés");
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow="Préférences"
        title="Paramètres de trading"
        subtitle="Valeurs par défaut appliquées à vos ordres et à vos alertes."
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Gestion du risque" subtitle="Utilisée par le ticket d'ordre">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Risque par trade (%)"
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={form.risk_per_trade}
              onChange={set("risk_per_trade")}
            />
            <TextField
              label="Perte journalière max. ($)"
              type="number"
              step="10"
              min="0"
              value={form.max_daily_loss}
              onChange={set("max_daily_loss")}
            />
            <TextField
              label="Stop-loss par défaut (pips)"
              type="number"
              step="1"
              min="0"
              value={form.default_sl_pips}
              onChange={set("default_sl_pips")}
            />
            <TextField
              label="Take-profit par défaut (pips)"
              type="number"
              step="1"
              min="0"
              value={form.default_tp_pips}
              onChange={set("default_tp_pips")}
            />
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[#6B7280]">
            Exemple : avec un solde de 5 000 $ et 1 % de risque, la perte maximale par position est de 50 $.
          </p>
        </Panel>

        <Panel title="Marchés & profil" subtitle="Personnalise l'interface">
          <div className="grid gap-3">
            <SelectField label="Classe d'actifs par défaut" value={form.preferred_asset} onChange={set("preferred_asset")}>
              {ASSETS.map((asset) => (
                <option key={asset} value={asset}>{asset}</option>
              ))}
            </SelectField>
            <SelectField label="Niveau d'expérience" value={form.trading_experience} onChange={set("trading_experience")}>
              {EXPERIENCE.map((level) => (
                <option key={level} value={level}>{level}</option>
              ))}
            </SelectField>
          </div>
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Notifications" subtitle="Alertes de la plateforme">
          <div className="space-y-2">
            {TOGGLES.map((toggle) => (
              <label
                key={toggle.key}
                className="flex cursor-pointer items-start justify-between gap-3 border-b border-[#1F2937]/60 pb-2 last:border-0 last:pb-0"
              >
                <span>
                  <span className="block text-[11.5px] font-semibold text-[#F9FAFB]">{toggle.label}</span>
                  <span className="block text-[10px] text-[#6B7280]">{toggle.detail}</span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(form[toggle.key])}
                  onChange={set(toggle.key)}
                  className="mt-0.5 h-4 w-4 accent-[#10B981]"
                />
              </label>
            ))}
          </div>
        </Panel>
      </div>

      <div className="mt-3">
        <PrimaryButton onClick={save} disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer les paramètres"}
        </PrimaryButton>
      </div>
    </AppShell>
  );
}