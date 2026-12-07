import { useState } from "react";
import { toast } from "@/lib/toast";
import { AuthError, SubmitButton, errorMessage } from "@/components/auth/parts";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { resendVerification, verifyEmail } from "@/lib/auth-fns";

// Six-digit email verification code; signs the visitor in once the code is accepted.
export function VerifyCodeForm({ email, onDone }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await verifyEmail({ data: { email, code } });
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Code invalide ou expiré."));
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    try {
      await resendVerification({ data: { email } });
      toast("Code envoyé", { description: "Consultez votre boîte de réception." });
    } catch (err) {
      setError(errorMessage(err, "Envoi impossible pour le moment."));
    }
  }

  return (
    <form onSubmit={submit}>
      <p className="mb-4 text-sm text-muted-foreground">
        Nous avons envoyé un code à 6 chiffres à <span className="font-medium text-foreground">{email}</span>.
      </p>
      <AuthError>{error}</AuthError>
      <div className="mb-6 flex justify-center">
        <InputOTP maxLength={6} value={code} onChange={setCode} autoFocus autoComplete="one-time-code">
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>
      <SubmitButton busy={busy} busyLabel="Vérification…" disabled={busy || code.length < 6}>
        Valider
      </SubmitButton>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Code non reçu ?{" "}
        <button type="button" onClick={resend} className="font-medium text-primary hover:underline">
          Renvoyer
        </button>
      </p>
    </form>
  );
}
