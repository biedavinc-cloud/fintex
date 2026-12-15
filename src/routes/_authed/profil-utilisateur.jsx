import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { db } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import { useTradingState } from "@/hooks/useTradingState";
import { useOnboarding } from "@/hooks/useOnboarding";
import { COUNTRIES } from "@/lib/countries";
import { formatMoney } from "@/lib/instruments";
import { formatDate } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, PrimaryButton, SelectField, TextField } from "@/components/app/ui";import { formatPhone, normalizePhone } from "@/lib/phone";


export const Route = createFileRoute("/_authed/profil-utilisateur")({
  head: () => ({ meta: [{ title: t("Profil · Fintex Capital") }] }),
  component: ProfilePage,
});

const pref = (user, key, fallback) => user?.[key] ?? user?.data?.[key] ?? fallback;

const LINKS = [
  { to: "/verification-kyc", label: "Vérification KYC", hint: "Documents et statut réglementaire" },
  { to: "/centre-securite", label: "Centre de sécurité", hint: "Mot de passe et double authentification" },
  { to: "/parametres-trading", label: "Paramètres de trading", hint: "Risque, notifications, marché par défaut" },
  { to: "/gestion-compte", label: "Gestion du compte", hint: "Solde, levier et palier tarifaire" },
];

function ProfilePage() {
  const { user, refresh } = useAuth();
  const { account } = useTradingState();
  const { state: onboarding } = useOnboarding();
  const [form, setForm] = useState({ phone: "", country: COUNTRIES[0] });
  const [busy, setBusy] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const checkPhone = () => {
    if (!form.phone.trim()) return setPhoneError("");
    const result = normalizePhone(form.phone, form.country);
    setPhoneError(result.ok ? "" : result.message);
    if (result.ok) setForm((prev) => ({ ...prev, phone: result.display }));
  };

  useEffect(() => {
    if (!user) return;
    setForm({
      phone: formatPhone(pref(user, "phone", onboarding?.profile?.phone ?? "")),
      country: pref(user, "country", onboarding?.profile?.country ?? COUNTRIES[0]),
    });
  }, [user, onboarding?.profile?.phone, onboarding?.profile?.country]);

  const save = async () => {
    const phone = normalizePhone(form.phone, form.country);
    if (!phone.ok) {
      setPhoneError(phone.message);
      return;
    }
    setBusy(true);
    try {
      await db.auth.updateMe({ phone: form.phone, country: form.country });
      await refresh();
      toast.success("Coordonnées mises à jour");
    } catch (error) {
      toast.error(error?.message || "Mise à jour impossible");
    } finally {
      setBusy(false);
    }
  };

  const profile = onboarding?.profile;
  const kycApproved = profile?.kyc_status === "approved";

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Compte"
        title="Profil"
        subtitle="Identité du titulaire, coordonnées et accès aux réglages du compte."
        actions={
          <Badge tone={kycApproved ? "up" : profile?.kyc_status === "pending" ? "warn" : "neutral"}>
            {kycApproved ? "Compte vérifié" : profile?.kyc_status === "pending" ? "KYC en cours" : "KYC à compléter"}
          </Badge>
        }
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Coordonnées" subtitle="Utilisées par le desk conformité">
          <div className="space-y-3">
            <TextField label="Nom complet" value={profile?.full_name || user?.full_name || ""} readOnly hint="Modifiable par le support après vérification" />
            <TextField label="Adresse e-mail" value={user?.email ?? ""} readOnly hint="Identifiant de connexion" />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Téléphone"
                value={form.phone}
                type="tel"
                autoComplete="tel"
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                onBlur={checkPhone}
                error={phoneError}
                placeholder="+971 50 123 4567"
              />
              <SelectField
                label="Pays de résidence"
                value={form.country}
                onChange={(event) => setForm({ ...form, country: event.target.value })}
              >
                {COUNTRIES.map((country) => (
                  <option key={country} value={country}>{country}</option>
                ))}
              </SelectField>
            </div>
            <PrimaryButton onClick={save} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer les coordonnées"}
            </PrimaryButton>
          </div>
        </Panel>

        <div className="space-y-3">
          <Panel title="Compte de négociation" subtitle="Résumé">
            <div className="space-y-1.5">
              {[
                ["Palier", account?.tier ?? "Prime"],
                ["Solde", `$${formatMoney(account?.balance ?? 0)}`],
                ["Levier", `1:${account?.leverage ?? 400}`],
                ["Ouvert le", account?.created_date ? formatDate(account.created_date) : "—"],
                ["Statut", profile?.account_status === "active" ? "Actif" : profile?.account_status ?? "Actif"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between border-b border-ui-line/60 pb-1.5 last:border-0 last:pb-0">
                  <span className="text-[10.5px] text-ui-subtle">{label}</span>
                  <span className="text-[11.5px] font-medium text-ui-strong">{value}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Réglages du compte" subtitle="Accès direct" bodyClassName="">
            {LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="block border-b border-ui-line/70 px-4 py-2.5 last:border-0 hover:bg-ui-panel"
              >
                <p className="text-[11.5px] font-semibold text-ui-strong">{link.label}</p>
                <p className="text-[10px] text-ui-subtle">{link.hint}</p>
              </Link>
            ))}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}