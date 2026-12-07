import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Loader2 } from "lucide-react";
import { adminGetSettings, adminSaveSettings, adminTestCrm } from "@/lib/admin-fns";
import { PrimaryButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";
import { bonusLabel, computeBonus } from "@/lib/bonus";
import { requiredLotsForBonus, wageringLabel } from "@/lib/wagering";
import { PROVIDERS, isProviderConfigured } from "@/lib/psp";

// What each deposit method needs before it is shown to clients.
const SETUP_HINT = {
  payunit: "Masqué : renseignez le coffre PayUnit (PSP & coffres).",
  paypal_checkout: "Masqué : renseignez le coffre PayPal (paiement automatique) ou le lien PayPal Checkout ci-dessus.",
  usdt_trc20: "Masqué : renseignez l'adresse de dépôt USDT ci-dessus.",
  izichange_usdt: "Masqué : renseignez le coffre iZiChange et l'adresse USDT.",
  paypal: "Masqué : renseignez l'e-mail PayPal de réception ci-dessus.",
  bank_transfer: "Masqué : renseignez l'IBAN ou le numéro de compte ci-dessus.",
};

export const Route = createFileRoute("/_authed/admin/parametres")({
  head: () => ({ meta: [{ title: t("Paramètres & CRM · Back-office Fintex") }] }),
  component: SettingsPage,
});

const EMPTY = {
  usdt_address: "",
  usdt_network: "TRC20",
  payunit_merchant: "",
  paypal_email: "",
  paypal_checkout_link: "",
  bank_beneficiary: "",
  bank_name: "",
  bank_iban: "",
  bank_account_number: "",
  bank_swift: "",
  disabled_providers: [],
  support_email: "",
  deposit_note: "",
  withdrawal_note: "",
  min_deposit: 10,
  min_withdrawal: 10,
  dual_approval_threshold: 0,
  welcome_bonus_enabled: false,
  welcome_bonus_percent: 0,
  bonus_type: "percent",
  bonus_fixed: 0,
  bonus_rule: "first_deposit",
  bonus_min_deposit: 0,
  bonus_max: 0,
  bonus_wagering_multiplier: 1,
  bonus_min_volume: 0,
  crm_enabled: false,
  crm_provider: "generic",
  crm_webhook_url: "",
  crm_events: "",
};

function SettingsPage() {
  const [form, setForm] = useState(EMPTY);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const data = await adminGetSettings();
    setSettings(data);
    if (data) {
      const clean = Object.fromEntries(Object.keys(EMPTY).map((key) => [key, data[key] ?? EMPTY[key]]));
      setForm(clean);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch(() => setLoading(false));
  }, [load]);

  const set = (key) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleProvider = (id) =>
    setForm((prev) => {
      const disabled = new Set(prev.disabled_providers ?? []);
      if (disabled.has(id)) disabled.delete(id);
      else disabled.add(id);
      return { ...prev, disabled_providers: [...disabled] };
    });

  const save = async () => {
    setBusy("save");
    try {
      await adminSaveSettings({
        data: {
          ...form,
          min_deposit: Number(form.min_deposit) || 10,
          min_withdrawal: Number(form.min_withdrawal) || 10,
          dual_approval_threshold: Math.max(0, Number(form.dual_approval_threshold) || 0),
          welcome_bonus_percent: Number(form.welcome_bonus_percent) || 0,
          bonus_fixed: Number(form.bonus_fixed) || 0,
          bonus_min_deposit: Number(form.bonus_min_deposit) || 0,
          bonus_max: Number(form.bonus_max) || 0,
          bonus_wagering_multiplier: Number(form.bonus_wagering_multiplier) || 0,
          bonus_min_volume: Number(form.bonus_min_volume) || 0,
        },
      });
      toast.success("Paramètres enregistrés");
      await load();
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    try {
      const result = await adminTestCrm();
      toast.success(result.ok ? `Webhook répondu ${result.status}` : `Réponse ${result.status}`);
      await load();
    } catch (error) {
      toast.error(error?.message || "Test impossible");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
      </div>
    );
  }

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Configuration</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">PSP, bonus, limites & CRM</h1>
      <p className="mt-1 max-w-[640px] text-[11px] leading-relaxed text-[#9CA3AF]">
        Coordonnées de règlement affichées aux clients, seuils de dépôt et de retrait, et synchronisation CRM sortante.
      </p>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">USDT · iZiChange</p>
          <div className="mt-2 space-y-2">
            <TextField label="Adresse de dépôt USDT" value={form.usdt_address} onChange={set("usdt_address")} placeholder="T…" />
            <SelectField label="Réseau" value={form.usdt_network} onChange={set("usdt_network")}>
              {["TRC20", "ERC20", "BEP20"].map((network) => <option key={network} value={network}>{network}</option>)}
            </SelectField>
          </div>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">PayUnit & PayPal</p>
          <div className="mt-2 space-y-2">
            <TextField label="Identifiant marchand PayUnit" value={form.payunit_merchant} onChange={set("payunit_merchant")} placeholder="PU-…" />
            <TextField label="Compte PayPal de réception" value={form.paypal_email} onChange={set("paypal_email")} placeholder="payments@fintexcapital.ae" />
            <TextField
              label="Lien PayPal Checkout (carte bancaire)"
              value={form.paypal_checkout_link}
              onChange={set("paypal_checkout_link")}
              placeholder="https://www.paypal.com/ncp/payment/…"
              hint="Lien de paiement hébergé par votre compte PayPal ; les cartes y sont acceptées."
            />
          </div>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Virement bancaire</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <TextField label="Bénéficiaire" value={form.bank_beneficiary} onChange={set("bank_beneficiary")} placeholder="Fintex Capital Ltd" />
            <TextField label="Banque" value={form.bank_name} onChange={set("bank_name")} />
            <TextField label="IBAN" value={form.bank_iban} onChange={set("bank_iban")} className="font-mono" />
            <TextField label="Numéro de compte" value={form.bank_account_number} onChange={set("bank_account_number")} />
            <TextField label="BIC / SWIFT" value={form.bank_swift} onChange={set("bank_swift")} className="font-mono" />
          </div>
          <p className="mt-2 text-[9.5px] text-[#4B5563]">Affichées au client dans les instructions de dépôt par virement.</p>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Moyens de paiement actifs</p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {PROVIDERS.map((provider) => (
              <label key={provider.id} className="flex items-start gap-2 text-[11px] text-[#D1D5DB]">
                <input
                  type="checkbox"
                  checked={!(form.disabled_providers ?? []).includes(provider.id)}
                  onChange={() => toggleProvider(provider.id)}
                  className="h-3.5 w-3.5 accent-[#10B981]"
                />
                <span className="min-w-0">
                  {provider.label} <span className="text-[#6B7280]">· {provider.tag}</span>
                  {(() => {
                    const ready = isProviderConfigured(form, provider.id, new Set(settings?._vaults ?? []));
                    return (
                      <span className={`block text-[9.5px] ${ready ? "text-[#10B981]" : "text-[#F59E0B]"}`}>
                        {ready ? "Prêt · visible par les clients" : SETUP_HINT[provider.id]}
                      </span>
                    );
                  })()}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[9.5px] text-[#4B5563]">
            Un moyen n'est proposé aux clients que s'il est coché et configuré. PayUnit, PayPal (coffre) et USDT sont
            crédités automatiquement après confirmation ; le virement et PayPal sans coffre sont validés par le desk.
          </p>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Limites & support</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <TextField label="Dépôt minimum (USD)" type="number" value={form.min_deposit} onChange={set("min_deposit")} />
            <TextField label="Retrait minimum (USD)" type="number" value={form.min_withdrawal} onChange={set("min_withdrawal")} />
            <TextField
              label="Double validation à partir de (USD, 0 = désactivée)"
              type="number"
              value={form.dual_approval_threshold}
              onChange={set("dual_approval_threshold")}
              className="sm:col-span-2"
            />
            <TextField label="E-mail support" value={form.support_email} onChange={set("support_email")} placeholder="support@fintexcapital.ae" className="sm:col-span-2" />
            <TextAreaField label="Note affichée sur les dépôts" value={form.deposit_note} onChange={set("deposit_note")} className="sm:col-span-2" />
            <TextAreaField label="Note affichée sur les retraits" value={form.withdrawal_note} onChange={set("withdrawal_note")} className="sm:col-span-2" />
          </div>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Règles de bonus</p>
            <label className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
              <input
                type="checkbox"
                checked={Boolean(form.welcome_bonus_enabled)}
                onChange={set("welcome_bonus_enabled")}
                className="h-3.5 w-3.5 accent-[#10B981]"
              />
              Activer le bonus
            </label>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField label="Type de bonus" value={form.bonus_type} onChange={set("bonus_type")}>
              <option value="percent">Pourcentage du dépôt</option>
              <option value="fixed">Montant fixe (USD)</option>
            </SelectField>
            <TextField
              label="Pourcentage (%)"
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={form.welcome_bonus_percent}
              onChange={set("welcome_bonus_percent")}
            />
            <TextField
              label="Montant fixe (USD)"
              type="number"
              min="0"
              step="1"
              value={form.bonus_fixed}
              onChange={set("bonus_fixed")}
            />
            <SelectField label="Déclencheur" value={form.bonus_rule} onChange={set("bonus_rule")}>
              <option value="first_deposit">Premier dépôt uniquement</option>
              <option value="every_deposit">Chaque dépôt</option>
            </SelectField>
            <TextField
              label="Dépôt minimum pour y être éligible (USD)"
              type="number"
              min="0"
              step="1"
              value={form.bonus_min_deposit}
              onChange={set("bonus_min_deposit")}
            />
            <TextField
              label="Plafond du bonus (USD, 0 = aucun)"
              type="number"
              min="0"
              step="1"
              value={form.bonus_max}
              onChange={set("bonus_max")}
            />
            <TextField
              label="Volume requis (lots par 100 $ de bonus)"
              type="number"
              min="0"
              step="0.1"
              value={form.bonus_wagering_multiplier}
              onChange={set("bonus_wagering_multiplier")}
              hint="Le bonus reste verrouillé jusqu'à ce volume négocié."
            />
            <TextField
              label="Volume minimum imposé (lots, 0 = aucun)"
              type="number"
              min="0"
              step="0.1"
              value={form.bonus_min_volume}
              onChange={set("bonus_min_volume")}
            />
          </div>
          <p className="mt-2 border-t border-[#1F2937] pt-2 text-[10px] leading-relaxed text-[#9CA3AF]">
            Règle active : <span className="text-[#10B981]">{bonusLabel(form) || "bonus désactivé"}</span>. Sur un
            dépôt de 500 $ validé, le client reçoit ${computeBonus(form, 500, true).toFixed(2)} de bonus, avec une
            transaction « bonus » dans son historique. Retrait du bonus après{" "}
            {requiredLotsForBonus(computeBonus(form, 500, true), form)} lot(s) négocié(s) ({wageringLabel(form)}).
          </p>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">CRM / webhook sortant</p>
          <div className="mt-2 space-y-2">
            <SelectField label="Fournisseur" value={form.crm_provider} onChange={set("crm_provider")}>
              <option value="generic">Webhook générique</option>
              <option value="zapier">Zapier</option>
              <option value="make">Make</option>
              <option value="hubspot">HubSpot</option>
            </SelectField>
            <TextField
              label="URL du webhook"
              value={form.crm_webhook_url}
              onChange={set("crm_webhook_url")}
              placeholder="https://hooks.zapier.com/…"
            />
            <TextField
              label="Événements (vide = tous)"
              value={form.crm_events}
              onChange={set("crm_events")}
              placeholder="kyc.approved, deposit.completed"
            />
            <label className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
              <input type="checkbox" checked={Boolean(form.crm_enabled)} onChange={set("crm_enabled")} className="h-3.5 w-3.5 accent-[#10B981]" />
              Activer la synchronisation CRM
            </label>
            <p className="text-[9.5px] leading-relaxed text-[#4B5563]">
              Événements envoyés en JSON : inscription, KYC soumis/validé/refusé, dépôt demandé/validé, retrait
              demandé/validé, premier trade.
              {settings?.crm_last_at && ` Dernier envoi : ${settings.crm_last_status || "—"}.`}
            </p>
            <button
              type="button"
              onClick={test}
              disabled={busy === "test"}
              className="border border-[#1F2937] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB]"
            >
              {busy === "test" ? "Test…" : "Tester le webhook"}
            </button>
          </div>
        </section>
      </div>

      <div className="mt-4">
        <PrimaryButton onClick={save} disabled={busy === "save"}>
          {busy === "save" ? "Enregistrement…" : "Enregistrer les paramètres"}
        </PrimaryButton>
      </div>
    </div>
  );
}