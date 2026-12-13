import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Loader2 } from "lucide-react";
import { adminGetSettings, adminSaveSettings, adminSetUsdtAddress, adminTestCrm } from "@/lib/admin-fns";
import { PrimaryButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";
import { bonusLabel, computeBonus } from "@/lib/bonus";
import { requiredLotsForBonus, wageringLabel } from "@/lib/wagering";
import { PROVIDERS, isProviderConfigured } from "@/lib/psp";
import { cleanPasted, replaceOnPaste, stripInvisible } from "@/lib/payouts";

// What each deposit method needs before it is shown to clients.
const SETUP_HINT = {
  payunit: "Masqué : renseignez le coffre PayUnit (PSP & coffres).",
  paypal_checkout: "Masqué : renseignez le coffre PayPal (paiement automatique) ou le lien PayPal Checkout ci-dessus.",
  usdt_trc20: "Masqué : renseignez l'adresse USDT TRC20 en haut de la page.",
  izichange_usdt: "Masqué : renseignez le coffre iZiChange et l'adresse USDT.",
  paypal: "Masqué : renseignez l'e-mail PayPal de réception ci-dessus.",
  bank_transfer: "Masqué : renseignez l'IBAN ou le numéro de compte ci-dessus.",
};

export const Route = createFileRoute("/_authed/admin/parametres")({
  head: () => ({ meta: [{ title: t("Paramètres & CRM · Back-office Fintex") }] }),
  component: SettingsPage,
});

const EMPTY = {
  payunit_merchant: "",
  paypal_email: "",
  paypal_checkout_link: "",
  bank_beneficiary: "",
  bank_name: "",
  bank_iban: "",
  bank_account_number: "",
  bank_swift: "",
  disabled_providers: [],
  support_email: "support@fintexcapital.vip",
  support_phone: "",
  support_whatsapp: "",
  support_hours: "",
  office_address: "",
  deposit_note: "",
  withdrawal_note: "",
  min_deposit: 200,
  min_withdrawal: 10,
  dual_approval_threshold: 0,
  welcome_bonus_enabled: false,
  welcome_bonus_percent: 20,
  welcome_bonus_crypto_percent: 50,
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
          min_deposit: Math.max(200, Number(form.min_deposit) || 200),
          min_withdrawal: Number(form.min_withdrawal) || 10,
          dual_approval_threshold: Math.max(0, Number(form.dual_approval_threshold) || 0),
          welcome_bonus_percent: Number(form.welcome_bonus_percent) || 0,
          welcome_bonus_crypto_percent: Number(form.welcome_bonus_crypto_percent) || 0,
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
      <h1 className="mt-1 font-display text-[22px] font-bold text-ui-strong">PSP, bonus, limites & CRM</h1>
      <p className="mt-1 max-w-[640px] text-[11px] leading-relaxed text-ui-muted">
        Coordonnées de règlement affichées aux clients, seuils de dépôt et de retrait, et synchronisation CRM sortante.
      </p>

      <UsdtAddressCard
        saved={settings?.usdt_address ?? ""}
        onSaved={async (address) => {
          setForm((prev) => ({ ...prev, usdt_address: address, usdt_network: "TRC20" }));
          await load();
        }}
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <section className="border border-ui-line bg-ui-panel px-4 py-3 lg:col-span-2">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Service client (affiché sur le site, la plateforme et les e-mails)</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <TextField label="E-mail du support" value={form.support_email} onChange={set("support_email")} placeholder="support@fintexcapital.vip" />
            <TextField label="Téléphone du service client" value={form.support_phone} onChange={set("support_phone")} placeholder="+971 4 000 0000" hint="Avec l'indicatif pays. Laissé vide, il n'est pas affiché." />
            <TextField label="WhatsApp (numéro)" value={form.support_whatsapp} onChange={set("support_whatsapp")} placeholder="+357 99 000000" hint="Optionnel : bouton WhatsApp sur la page contact." />
            <TextField label="Horaires" value={form.support_hours} onChange={set("support_hours")} placeholder="Lun–ven 09:00–18:00 (GMT+4)" />
            <TextField label="Adresse du bureau" value={form.office_address} onChange={set("office_address")} placeholder="Limassol, Chypre" className="sm:col-span-2" />
          </div>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">PayUnit & PayPal</p>
          <div className="mt-2 space-y-2">
            <TextField label="Identifiant marchand PayUnit" value={form.payunit_merchant} onChange={set("payunit_merchant")} placeholder="ex. PU-12345" />
            <TextField label="Compte PayPal de réception" value={form.paypal_email} onChange={set("paypal_email")} placeholder="ex. paiements@votredomaine.com" />
            <TextField
              label="Lien PayPal Checkout (carte bancaire)"
              value={form.paypal_checkout_link}
              onChange={set("paypal_checkout_link")}
              placeholder="ex. https://www.paypal.com/ncp/payment/…"
              hint="Lien de paiement hébergé par votre compte PayPal ; les cartes y sont acceptées."
            />
          </div>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Virement bancaire</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <TextField label="Bénéficiaire" value={form.bank_beneficiary} onChange={set("bank_beneficiary")} placeholder="ex. Fintex Capital Ltd" />
            <TextField label="Banque" value={form.bank_name} onChange={set("bank_name")} />
            <TextField label="IBAN" value={form.bank_iban} onChange={set("bank_iban")} className="font-mono" />
            <TextField label="Numéro de compte" value={form.bank_account_number} onChange={set("bank_account_number")} />
            <TextField label="BIC / SWIFT" value={form.bank_swift} onChange={set("bank_swift")} className="font-mono" />
          </div>
          <p className="mt-2 text-[9.5px] text-ui-faint">Affichées au client dans les instructions de dépôt par virement.</p>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Moyens de paiement actifs</p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {PROVIDERS.map((provider) => (
              <label key={provider.id} className="flex items-start gap-2 text-[11px] text-ui-body">
                <input
                  type="checkbox"
                  checked={!(form.disabled_providers ?? []).includes(provider.id)}
                  onChange={() => toggleProvider(provider.id)}
                  className="h-3.5 w-3.5 accent-[#10B981]"
                />
                <span className="min-w-0">
                  {provider.label} <span className="text-ui-subtle">· {provider.tag}</span>
                  {(() => {
                    const ready = isProviderConfigured(
                      { ...form, usdt_address: settings?.usdt_address ?? "" },
                      provider.id,
                      new Set(settings?._vaults ?? [])
                    );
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
          <p className="mt-2 text-[9.5px] text-ui-faint">
            Un moyen n'est proposé aux clients que s'il est coché et configuré. PayUnit, PayPal (coffre) et USDT sont
            crédités automatiquement après confirmation ; le virement et PayPal sans coffre sont validés par le desk.
          </p>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Limites & support</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <TextField label="Dépôt minimum (USD · 200 au moins)" type="number" min="200" value={form.min_deposit} onChange={set("min_deposit")} />
            <TextField label="Retrait minimum (USD)" type="number" value={form.min_withdrawal} onChange={set("min_withdrawal")} />
            <TextField
              label="Double validation à partir de (USD, 0 = désactivée)"
              type="number"
              value={form.dual_approval_threshold}
              onChange={set("dual_approval_threshold")}
              className="sm:col-span-2"
            />
            <TextAreaField label="Note affichée sur les dépôts" value={form.deposit_note} onChange={set("deposit_note")} className="sm:col-span-2" />
            <TextAreaField label="Note affichée sur les retraits" value={form.withdrawal_note} onChange={set("withdrawal_note")} className="sm:col-span-2" />
          </div>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Règles de bonus</p>
            <label className="flex items-center gap-2 text-[11px] text-ui-muted">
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
              label="Pourcentage · dépôt crypto USDT (%)"
              type="number"
              min="0"
              max="200"
              step="0.5"
              value={form.welcome_bonus_crypto_percent}
              onChange={set("welcome_bonus_crypto_percent")}
            />
            <TextField
              label="Pourcentage · autres moyens (%)"
              type="number"
              min="0"
              max="200"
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
          <p className="mt-2 border-t border-ui-line pt-2 text-[10px] leading-relaxed text-ui-muted">
            Règle active : <span className="text-[#10B981]">{bonusLabel(form) || "bonus désactivé"}</span>. Sur un
            dépôt de 500 $ validé, le client reçoit ${computeBonus(form, 500, true).toFixed(2)} de bonus, avec une
            transaction « bonus » dans son historique. Retrait du bonus après{" "}
            {requiredLotsForBonus(computeBonus(form, 500, true), form)} lot(s) négocié(s) ({wageringLabel(form)}).
          </p>
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">CRM / webhook sortant</p>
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
            <label className="flex items-center gap-2 text-[11px] text-ui-muted">
              <input type="checkbox" checked={Boolean(form.crm_enabled)} onChange={set("crm_enabled")} className="h-3.5 w-3.5 accent-[#10B981]" />
              Activer la synchronisation CRM
            </label>
            <p className="text-[9.5px] leading-relaxed text-ui-faint">
              Événements envoyés en JSON : inscription, KYC soumis/validé/refusé, dépôt demandé/validé, retrait
              demandé/validé, premier trade.
              {settings?.crm_last_at && ` Dernier envoi : ${settings.crm_last_status || "—"}.`}
            </p>
            <button
              type="button"
              onClick={test}
              disabled={busy === "test"}
              className="border border-ui-line px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ui-muted hover:text-ui-strong"
            >
              {busy === "test" ? "Test…" : "Tester le webhook"}
            </button>
          </div>
        </section>
      </div>

      <div className="sticky bottom-0 z-10 -mx-3 mt-4 border-t border-ui-line bg-ui-bg/95 px-3 py-3 backdrop-blur lg:-mx-6 lg:px-6">
        <PrimaryButton onClick={save} disabled={busy === "save"} className="w-full sm:w-auto">
          {busy === "save" ? "Enregistrement…" : "Enregistrer les paramètres"}
        </PrimaryButton>
      </div>
    </div>
  );
}

const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const cleanAddress = (value) => value.replace(/[\s\u200B-\u200D\uFEFF]/g, "");

// USDT (TRC20) deposit address — e.g. the Binance deposit address for USDT on the TRON network. Saved on its
// own, with format checking as you type; clients pay to it and deposits are verified on-chain.
function UsdtAddressCard({ saved, onSaved }) {
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(saved), [saved]);
  const address = cleanAddress(value);
  const valid = TRON_ADDRESS.test(address);
  const changed = address !== saved;

  const paste = async () => {
    try {
      setValue(cleanPasted(await navigator.clipboard.readText(), { compact: true, valid: (text) => TRON_ADDRESS.test(text) }));
    } catch {
      toast.error("Collage impossible : collez l'adresse dans le champ (appui long → Coller).");
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const result = await adminSetUsdtAddress({ data: { address } });
      toast.success(result.address ? "Adresse USDT TRC20 enregistrée : les dépôts USDT sont activés." : "Adresse USDT retirée");
      await onSaved(result.address);
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 border border-[#C8A96A]/40 bg-ui-panel px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#C8A96A]">Adresse de dépôt USDT · réseau TRC20</p>
        <span className={`text-[10px] font-semibold ${saved ? "text-[#10B981]" : "text-[#F59E0B]"}`}>
          {saved ? "Active · dépôts USDT visibles par les clients" : "Non renseignée · dépôts USDT masqués"}
        </span>
      </div>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input
          value={value}
          onChange={(event) => setValue(stripInvisible(event.target.value, { compact: true }))}
          onPaste={replaceOnPaste(setValue, { compact: true, valid: (text) => TRON_ADDRESS.test(text) })}
          onBlur={() => setValue(cleanAddress(value))}
          placeholder="T… (34 caractères)"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          inputMode="text"
          aria-label={t("Adresse de dépôt USDT")}
          className={`min-w-0 flex-1 border bg-ui-inset px-3 py-2.5 font-mono text-[12.5px] text-ui-strong outline-none ${
            !address ? "border-ui-line" : valid ? "border-[#10B981]/60" : "border-[#EF4444]/60"
          }`}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={paste}
            className="flex-1 border border-ui-line px-3 py-2.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ui-muted hover:text-ui-strong sm:flex-none"
          >
            Coller
          </button>
          <PrimaryButton onClick={submit} disabled={busy || !changed || (address !== "" && !valid)} className="flex-1 sm:flex-none">
            {busy ? "Enregistrement…" : "Enregistrer l'adresse"}
          </PrimaryButton>
        </div>
      </div>
      <p className={`mt-1.5 text-[10px] ${!address ? "text-ui-subtle" : valid ? "text-[#10B981]" : "text-[#EF4444]"}`}>
        {!address
          ? "Collez l'adresse de dépôt USDT de votre compte Binance (réseau TRON / TRC20)."
          : valid
            ? `Format TRC20 valide (${address.length} caractères).`
            : `Format invalide : une adresse TRC20 commence par T et compte 34 caractères (actuellement ${address.length}).`}
        {valid && (
          <>
            {" "}
            <a
              href={`https://tronscan.org/#/address/${address}`}
              target="_blank"
              rel="noreferrer"
              className="text-[#C8A96A] underline-offset-2 hover:underline"
            >
              Vérifier sur TronScan ↗
            </a>
          </>
        )}
      </p>
      <p className="mt-2 border-t border-ui-line pt-2 text-[10px] leading-relaxed text-ui-muted">
        Sur Binance : <span className="text-ui-strong">Portefeuille → Dépôt → Crypto → USDT → réseau « Tron (TRC20) »</span>, puis copiez
        l'adresse affichée. Pas de mémo pour l'USDT TRC20. Chaque hash déclaré par un client est vérifié sur la blockchain
        TRON et le compte est crédité automatiquement si le montant correspond.
      </p>
    </section>
  );
}