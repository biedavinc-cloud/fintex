import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Lock } from "lucide-react";
import { useState } from "react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, SubmitButton, errorMessage } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPassword } from "@/lib/auth-fns";

// The /reset-password page: reset emails and staff invitations link here with ?token=.
export function ResetPasswordPage() {
  // Read raw: the router's search parser could coerce the token.
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token");
  const invite = params.get("invite") === "1";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword({ data: { token, password } });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err, "Réinitialisation impossible."));
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthLayout
        icon={AlertTriangle}
        title="Lien invalide"
        subtitle="Ce lien de réinitialisation est incomplet"
        footer={
          <Link to="/forgot-password" className="font-medium text-primary hover:underline">
            Demander un nouveau lien
          </Link>
        }
      >
        <p className="text-center text-sm text-foreground">Le lien utilisé semble tronqué. Demandez un nouvel e-mail de réinitialisation.</p>
      </AuthLayout>
    );
  }

  if (done) {
    return (
      <AuthLayout icon={CheckCircle2} title="Mot de passe enregistré" subtitle="Vous pouvez maintenant vous connecter">
        <Link to="/login" className="inline-flex h-12 w-full items-center justify-center rounded-full bg-cta text-[11.5px] font-bold uppercase tracking-[0.16em] text-cta-foreground">
          Se connecter
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={Lock}
      title={invite ? "Bienvenue dans l'équipe" : "Nouveau mot de passe"}
      subtitle={invite ? "Choisissez le mot de passe de votre accès back-office" : "Saisissez votre nouveau mot de passe"}
    >
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="reset-password">Nouveau mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="reset-password" type="password" autoComplete="new-password" autoFocus placeholder="8 caractères minimum, lettres et chiffres" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pl-10" required minLength={8} />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="reset-confirm">Confirmer le mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="reset-confirm" type="password" autoComplete="new-password" placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-12 pl-10" required />
          </div>
        </div>
        <SubmitButton busy={busy} busyLabel="Enregistrement…">
          Enregistrer le mot de passe
        </SubmitButton>
      </form>
    </AuthLayout>
  );
}
