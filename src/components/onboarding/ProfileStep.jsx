import { useState } from "react";
import { toast } from "@/lib/toast";
import { ArrowRight } from "lucide-react";
import { saveClientProfile } from "@/lib/onboarding-fns";
import { COUNTRIES, countryFromPhone } from "@/lib/countries";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { PrimaryButton, SelectField, TextField } from "@/components/app/ui";

const EMPLOYMENT = ["Salarié", "Indépendant", "Dirigeant", "Étudiant", "Retraité", "Sans emploi"];
const INCOME = ["Moins de 25 000 $", "25 000 – 50 000 $", "50 000 – 100 000 $", "100 000 – 250 000 $", "Plus de 250 000 $"];
const FUNDS = ["Salaire", "Épargne", "Activité commerciale", "Investissements", "Héritage", "Autre"];
const EXPERIENCE = ["Aucune", "Moins d'un an", "1 – 3 ans", "3 – 5 ans", "Plus de 5 ans"];

export default function ProfileStep({ state, onSaved }) {
  const profile = state.profile ?? {};
  const [form, setForm] = useState({
    full_name: profile.full_name || state.user?.full_name || "",
    date_of_birth: profile.date_of_birth || "",
    nationality: profile.nationality || profile.country || state.user?.country || countryFromPhone(profile.phone || state.user?.phone),
    country: profile.country || state.user?.country || countryFromPhone(profile.phone || state.user?.phone),
    city: profile.city || "",
    address: profile.address || "",
    postal_code: profile.postal_code || "",
    phone: formatPhone(profile.phone || state.user?.phone || ""),
    occupation: profile.occupation || "",
    employment_status: profile.employment_status || EMPLOYMENT[0],
    annual_income: profile.annual_income || INCOME[1],
    source_of_funds: profile.source_of_funds || FUNDS[0],
    trading_experience: profile.trading_experience || EXPERIENCE[0],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  // On leaving the field the number is rewritten in international form, or flagged.
  const checkPhone = () => {
    if (!form.phone.trim()) return setPhoneError("");
    const result = normalizePhone(form.phone, form.country);
    setPhoneError(result.ok ? "" : result.message);
    if (result.ok) setForm((prev) => ({ ...prev, phone: result.display }));
  };

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.country || !form.nationality) {
      setError("Choisissez votre pays de résidence et votre nationalité.");
      return;
    }
    setBusy(true);
    try {
      await saveClientProfile({ data: form });
      toast.success("Profil enregistré");
      await onSaved();
    } catch (err) {
      setError(err?.message || "Impossible d'enregistrer le profil");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">Étape 1 · Profil</p>
      <h1 className="mt-2 font-display text-[26px] font-bold leading-tight text-ui-strong">
        Vos informations personnelles
      </h1>
      <p className="mt-2 max-w-[560px] text-[12px] leading-relaxed text-ui-muted">
        Ces informations constituent votre dossier d'ouverture de compte. Elles doivent correspondre à votre pièce
        d'identité et à votre justificatif de résidence.
      </p>

      {error && <p className="mt-4 border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-[11px] text-[#EF4444]">{error}</p>}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <TextField label="Nom complet" value={form.full_name} onChange={set("full_name")} placeholder="Nom et prénom" required />
        <TextField label="Date de naissance" type="date" value={form.date_of_birth} onChange={set("date_of_birth")} required />
        <SelectField label="Pays de résidence" value={form.country} onChange={set("country")} required>
          <option value="">Choisir</option>
          {COUNTRIES.map((country) => (
            <option key={country} value={country}>{country}</option>
          ))}
        </SelectField>
        <SelectField label="Nationalité" value={form.nationality} onChange={set("nationality")} required>
          <option value="">Choisir</option>
          {COUNTRIES.map((country) => (
            <option key={country} value={country}>{country}</option>
          ))}
        </SelectField>
        <TextField label="Téléphone (format international)" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} onBlur={checkPhone} error={phoneError} hint="Indicatif pays inclus, ex. +971 50 123 4567." placeholder="+971 50 123 4567" required />
        <TextField label="Ville" value={form.city} onChange={set("city")} placeholder="Dubai" />
        <TextField label="Adresse" value={form.address} onChange={set("address")} placeholder="Rue, immeuble, appartement" className="sm:col-span-2" />
        <TextField label="Code postal" value={form.postal_code} onChange={set("postal_code")} placeholder="00000" />
        <TextField label="Profession" value={form.occupation} onChange={set("occupation")} placeholder="Ingénieur, commerçant…" />
        <SelectField label="Situation professionnelle" value={form.employment_status} onChange={set("employment_status")}>
          {EMPLOYMENT.map((value) => <option key={value} value={value}>{value}</option>)}
        </SelectField>
        <SelectField label="Revenu annuel" value={form.annual_income} onChange={set("annual_income")}>
          {INCOME.map((value) => <option key={value} value={value}>{value}</option>)}
        </SelectField>
        <SelectField label="Origine des fonds" value={form.source_of_funds} onChange={set("source_of_funds")}>
          {FUNDS.map((value) => <option key={value} value={value}>{value}</option>)}
        </SelectField>
        <SelectField label="Expérience des marchés" value={form.trading_experience} onChange={set("trading_experience")} className="sm:col-span-2">
          {EXPERIENCE.map((value) => <option key={value} value={value}>{value}</option>)}
        </SelectField>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" disabled={busy} className="inline-flex items-center gap-2">
          {busy ? "Enregistrement…" : "Continuer vers la vérification"}
          {!busy && <ArrowRight className="h-3.5 w-3.5" />}
        </PrimaryButton>
        <p className="text-[10px] text-ui-subtle">Vos données ne sont jamais partagées avec des tiers non réglementés.</p>
      </div>
    </form>
  );
}