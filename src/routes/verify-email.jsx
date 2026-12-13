import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink } from "@/components/auth/parts";
import { verifyEmail } from "@/lib/auth-fns";

// Verification link from the sign-up email: confirms the address with the emailed code and opens the session.
export const Route = createFileRoute("/verify-email")({
  ssr: false,
  head: () => ({ meta: [{ title: t("Vérification de l'e-mail · Fintex Capital") }, { name: "robots", content: "noindex" }] }),
  component: VerifyEmailLink,
});

function VerifyEmailLink() {
  const [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const email = (params.get("email") ?? "").trim().toLowerCase();
    const code = (params.get("code") ?? "").trim();
    window.history.replaceState(null, "", "/verify-email");
    verifyEmail({ data: { email, code } })
      .then(() => window.location.replace("/onboarding"))
      .catch((caught) => setError(caught?.message ?? "Code invalide ou expiré. Demandez un nouveau code."));
  }, []);
  return (
    <AuthLayout title={error ? "Lien expiré" : "Vérification en cours…"} subtitle={error ? "" : "Confirmation de votre adresse e-mail"}>
      {error ? (
        <>
          <AuthError>{error}</AuthError>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            <AuthLink to="/login">Se connecter pour recevoir un nouveau code</AuthLink>
          </p>
        </>
      ) : (
        <p className="text-center text-sm text-muted-foreground">Un instant…</p>
      )}
    </AuthLayout>
  );
}
