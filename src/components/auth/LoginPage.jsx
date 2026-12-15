import { Lock, LogIn, Mail } from "lucide-react";
import { useRef, useState } from "react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, SubmitButton, errorMessage } from "@/components/auth/parts";
import { VerifyCodeForm } from "@/components/auth/VerifyCodeForm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login, requestMagicLink } from "@/lib/auth-fns";
import TurnstileWidget, { useTurnstileEnabled } from "@/components/auth/TurnstileWidget";
import { safeReturnTo } from "@/lib/authReturnTo";

// The /login page. ?returnTo= is where the visitor goes after signing in.
export function LoginPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState(null);
  const [magic, setMagic] = useState(null);
  const [remember, setRemember] = useState(true);
  const [human, setHuman] = useState(null);
  const turnstileRef = useRef(null);
  const captcha = useTurnstileEnabled();
  const needHuman = () => {
    if (captcha.siteKey && !human) {
      setError("Validez la vérification anti-robot.");
      return true;
    }
    return false;
  };

  async function sendMagicLink() {
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Saisissez votre adresse e-mail pour recevoir un lien de connexion.");
      return;
    }
    if (needHuman()) return;
    setBusy(true);
    try {
      const result = await requestMagicLink({ data: { email: email.trim().toLowerCase(), returnTo, turnstile: human ?? undefined } });
      if (!result.emailEnabled) setError("La connexion par lien n'est pas disponible pour le moment : utilisez votre mot de passe.");
      else setMagic(email.trim().toLowerCase());
    } catch (err) {
      setError(errorMessage(err, "Envoi impossible. Réessayez."));
      turnstileRef.current?.reset();
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (needHuman()) return;
    setBusy(true);
    try {
      const result = await login({ data: { email, password, remember, turnstile: human ?? undefined } });
      if (result?.verify) {
        setVerifyEmail(result.email);
        setBusy(false);
        return;
      }
      // A hard redirect: the app re-initializes with the new session.
      window.location.href = returnTo;
    } catch (err) {
      setError(errorMessage(err, "E-mail ou mot de passe incorrect."));
      turnstileRef.current?.reset();
      setBusy(false);
    }
  }

  if (magic) {
    return (
      <AuthLayout icon={Mail} title="Vérifiez votre boîte mail" subtitle="Un lien de connexion vous attend">
        <p className="text-center text-sm leading-relaxed text-muted-foreground">
          Si un compte existe pour <span className="font-semibold text-foreground">{magic}</span>, un lien de connexion sécurisé vient de lui être
          envoyé. Il est valable 15 minutes et ne fonctionne qu'une fois.
        </p>
        <p className="mt-5 text-center text-sm">
          <button type="button" className="text-primary hover:underline" onClick={() => setMagic(null)}>
            Revenir à la connexion
          </button>
        </p>
      </AuthLayout>
    );
  }

  if (verifyEmail) {
    return (
      <AuthLayout icon={Mail} title="Vérifiez votre e-mail" subtitle="Dernière étape avant d'accéder à votre compte">
        <VerifyCodeForm email={verifyEmail} onDone={() => (window.location.href = returnTo)} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={LogIn} title="Bon retour" subtitle="Connectez-vous à votre espace client">
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="login-email">E-mail</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="login-email" type="email" autoComplete="email" autoFocus placeholder="vous@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" required />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Mot de passe</Label>
            <AuthLink to="/forgot-password" returnTo={returnTo} className="text-xs text-primary hover:underline">
              Mot de passe oublié ?
            </AuthLink>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="login-password" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pl-10" required />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-[#C1121F]" />
          Se souvenir de moi
        </label>
        <TurnstileWidget ref={turnstileRef} action="login" onToken={setHuman} />
        <SubmitButton busy={busy} busyLabel="Connexion…">
          Se connecter
        </SubmitButton>
      </form>
      <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        <span className="h-px flex-1 bg-border dark:bg-white/10" /> ou <span className="h-px flex-1 bg-border dark:bg-white/10" />
      </div>
      <button
        type="button"
        onClick={sendMagicLink}
        disabled={busy}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-md border border-border text-sm font-semibold text-foreground transition-colors hover:border-ink/30 dark:border-white/15 dark:hover:border-white/30 disabled:opacity-60"
      >
        <Mail className="h-4 w-4" /> Recevoir un lien de connexion par e-mail
      </button>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Pas encore de compte ?{" "}
        <AuthLink to="/register" returnTo={returnTo}>
          Ouvrir un compte
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
