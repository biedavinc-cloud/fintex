import { ArrowLeft, Mail } from "lucide-react";
import { useRef, useState } from "react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthLink, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestPasswordReset } from "@/lib/auth-fns";
import TurnstileWidget, { useTurnstileEnabled } from "@/components/auth/TurnstileWidget";
import { safeReturnTo } from "@/lib/authReturnTo";

// The /forgot-password page. Always ends in the generic "if an account exists" message: the server does not
// reveal whether the address is registered, and neither does the UI.
export function ForgotPasswordPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const [human, setHuman] = useState(null);
  const [error, setError] = useState("");
  const turnstileRef = useRef(null);
  const captcha = useTurnstileEnabled();

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (captcha.siteKey && !human) {
      setError("Validez la vérification anti-robot.");
      return;
    }
    setBusy(true);
    let emailEnabled = true;
    try {
      const result = await requestPasswordReset({ data: { email, turnstile: human ?? undefined } });
      emailEnabled = result?.emailEnabled !== false;
    } catch (err) {
      if (err?.code === "TURNSTILE_FAILED" || /anti-robot|anti-bot|bot/i.test(err?.message ?? "")) {
        setError(err.message);
        turnstileRef.current?.reset();
        setBusy(false);
        return;
      }
      // Any other outcome looks the same (no account enumeration).
    }
    setBusy(false);
    setSent({ emailEnabled });
  }

  return (
    <AuthLayout icon={Mail} title="Mot de passe oublié" subtitle="Recevez un lien pour le réinitialiser">
      {sent ? (
        <p className="text-center text-sm text-foreground">
          {sent.emailEnabled
            ? "Si un compte existe pour cette adresse, un lien de réinitialisation vient de vous être envoyé. Il est valable 1 heure."
            : "La réinitialisation par e-mail n'est pas encore disponible. Contactez le support client : un conseiller vous enverra un lien sécurisé après vérification de votre identité."}
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="forgot-email">Adresse e-mail</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input id="forgot-email" type="email" autoComplete="email" autoFocus placeholder="vous@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" required />
            </div>
          </div>
          <TurnstileWidget ref={turnstileRef} action="reset" onToken={setHuman} />
          {error && <p className="text-sm text-red-400">{error}</p>}
          <SubmitButton busy={busy} busyLabel="Envoi…">
            Envoyer le lien
          </SubmitButton>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <AuthLink to="/login" returnTo={returnTo}>
          <ArrowLeft className="mr-1 inline h-3 w-3" aria-hidden="true" />
          Retour à la connexion
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
