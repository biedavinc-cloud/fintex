import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink } from "@/components/auth/parts";
import { consumeMagicLink } from "@/lib/auth-fns";
import { sanitizeReturnTo } from "@/lib/authReturnTo";

// Landing page of the sign-in link sent by email: consumes the single-use token, opens the session.
export const Route = createFileRoute("/magic-link")({
  ssr: false,
  head: () => ({ meta: [{ title: t("Connexion · Fintex Capital") }, { name: "robots", content: "noindex" }] }),
  component: MagicLink,
});

function MagicLink() {
  const [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token") ?? "";
    const back = sanitizeReturnTo(params.get("returnTo"));
    // The token leaves the address bar (and the browser history) right away.
    window.history.replaceState(null, "", "/magic-link");
    consumeMagicLink({ data: { token } })
      .then(() => window.location.replace(back && back !== "/" ? back : "/tableau-bord"))
      .catch((caught) => setError(caught?.message ?? "Lien invalide ou expiré."));
  }, []);
  return (
    <AuthLayout title={error ? "Lien expiré" : "Connexion en cours…"} subtitle={error ? "" : "Vérification de votre lien sécurisé"}>
      {error ? (
        <>
          <AuthError>{error}</AuthError>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            <AuthLink to="/login">Recevoir un nouveau lien</AuthLink>
          </p>
        </>
      ) : (
        <p className="text-center text-sm text-muted-foreground">Un instant…</p>
      )}
    </AuthLayout>
  );
}
