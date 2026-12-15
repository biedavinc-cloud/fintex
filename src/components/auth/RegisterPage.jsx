import { Lock, Mail, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, SubmitButton, errorMessage } from "@/components/auth/parts";
import TurnstileWidget, { useTurnstileEnabled } from "@/components/auth/TurnstileWidget";
import { useRef } from "react";
import { VerifyCodeForm } from "@/components/auth/VerifyCodeForm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { register } from "@/lib/auth-fns";
import { safeReturnTo } from "@/lib/authReturnTo";
import { COUNTRIES } from "@/lib/countries";import { normalizePhone } from "@/lib/phone";


/**
 * The /register page. When transactional email is configured the account is confirmed with a 6-digit code
 * before the first sign-in; otherwise the visitor is signed in right away.
 */
export function RegisterPage() {
  // Tier chosen on the landing page (?tier=pro): pre-selected later on the deposit form.
  const [refCode, setRefCode] = useState("");
  const [refOpen, setRefOpen] = useState(false);
  useEffect(() => {
    // Partner link (/r/CODE or ?ref=CODE): the code is shown and sent with the sign-up.
    const ref = (new URLSearchParams(window.location.search).get("ref") ?? "").trim().toUpperCase();
    if (/^[A-Z0-9]{5,16}$/.test(ref)) {
      setRefCode(ref);
      setRefOpen(true);
    }
    const tier = new URLSearchParams(window.location.search).get("tier");
    if (["prime", "pro", "elite"].includes(tier)) {
      try {
        window.localStorage.setItem("fx_tier", tier);
      } catch {
        // Storage unavailable.
      }
    }
  }, []);
  const requestedReturn = safeReturnTo();
  const returnTo = requestedReturn && requestedReturn !== "/" ? requestedReturn : "/onboarding";
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState(COUNTRIES[0]);
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const checkPhone = () => {
    if (!phone.trim()) return setPhoneError("");
    const result = normalizePhone(phone, country);
    setPhoneError(result.ok ? "" : result.message);
    if (result.ok) setPhone(result.display);
  };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState(null);
  const [human, setHuman] = useState(null);
  const turnstileRef = useRef(null);
  const captcha = useTurnstileEnabled();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    const normalized = normalizePhone(phone, country);
    if (!normalized.ok) {
      setPhoneError(normalized.message);
      return;
    }
    if (password !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    if (!accepted) {
      setError("Vous devez accepter les conditions d'utilisation.");
      return;
    }
    if (captcha.siteKey && !human) {
      setError("Validez la vérification anti-robot.");
      return;
    }
    setBusy(true);
    try {
      const result = await register({
        data: { email, password, full_name: fullName.trim(), country, phone: phone.trim(), ...(refCode.trim() ? { ref_code: refCode.trim().toUpperCase() } : {}), turnstile: human ?? undefined },
      });
      if (result?.verify) {
        setVerifyEmail(result.email);
        setBusy(false);
        return;
      }
      window.location.href = returnTo;
    } catch (err) {
      setError(errorMessage(err, "Inscription impossible. Vérifiez les informations saisies."));
      turnstileRef.current?.reset();
      setBusy(false);
    }
  }

  if (verifyEmail) {
    return (
      <AuthLayout icon={Mail} title="Vérifiez votre e-mail" subtitle="Confirmez votre adresse pour activer le compte">
        <VerifyCodeForm email={verifyEmail} onDone={() => (window.location.href = returnTo)} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={UserPlus} title="Ouvrir un compte" subtitle="Quelques minutes suffisent">
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="register-email">E-mail</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-email" type="email" autoComplete="email" autoFocus placeholder="vous@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-name">Nom complet</Label>
          <Input id="register-name" autoComplete="name" placeholder="Prénom Nom" value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-12" disabled={busy} required minLength={2} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="register-country">Pays</Label>
            <select
              id="register-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              disabled={busy}
              required
              className="h-12 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {COUNTRIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="register-phone">Téléphone</Label>
            <Input id="register-phone" type="tel" autoComplete="tel" placeholder="+971 50 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={checkPhone} aria-invalid={phoneError ? true : undefined} aria-describedby="register-phone-help" className={`h-12 ${phoneError ? "border-destructive" : ""}`} disabled={busy} required />
            <p id="register-phone-help" className={`text-xs ${phoneError ? "text-destructive" : "text-muted-foreground"}`}>{phoneError || "Format international, indicatif pays inclus."}</p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-password">Mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-password" type="password" autoComplete="new-password" placeholder="8 caractères minimum, lettres et chiffres" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pl-10" disabled={busy} required minLength={8} />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-confirm">Confirmer le mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-confirm" type="password" autoComplete="new-password" placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        {refOpen ? (
          <div className="space-y-2">
            <Label htmlFor="register-ref">Code partenaire (facultatif)</Label>
            <Input id="register-ref" value={refCode} onChange={(e) => setRefCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} maxLength={16} className="h-12 uppercase tracking-[0.12em]" disabled={busy} placeholder="ABCD2345" />
          </div>
        ) : (
          <button type="button" onClick={() => setRefOpen(true)} className="text-xs font-semibold text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Vous avez un code partenaire ?
          </button>
        )}
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-[#C1121F]" />
          <span>
            J'accepte les conditions d'utilisation et je reconnais que les CFD sont des instruments complexes comportant un
            risque élevé de perte en capital.
          </span>
        </label>
        <TurnstileWidget ref={turnstileRef} action="signup" onToken={setHuman} />
        <SubmitButton busy={busy} busyLabel="Création du compte…">
          Créer mon compte
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Déjà client ?{" "}
        <AuthLink to="/login" returnTo={returnTo}>
          Se connecter
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
