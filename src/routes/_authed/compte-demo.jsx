import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { switchTradingAccount } from "@/lib/account-fns";

// "Open a demo account": switches the signed-in client to their demo account ($10,000 virtual) and opens the terminal.
export const Route = createFileRoute("/_authed/compte-demo")({
  ssr: false,
  head: () => ({ meta: [{ title: t("Compte démo · Fintex Capital") }] }),
  component: DemoAccount,
});

function DemoAccount() {
  const [error, setError] = useState("");
  useEffect(() => {
    switchTradingAccount({ data: { kind: "demo" } })
      .then(() => window.location.replace("/terminal"))
      .catch((caught) => setError(caught?.message ?? "Ouverture du compte démo impossible."));
  }, []);
  return (
    <div className="grid min-h-screen place-items-center bg-ui-bg px-6 text-center">
      <div>
        <p className="font-display text-[18px] font-bold text-ui-strong">{error ? "Compte démo indisponible" : "Ouverture de votre compte démo…"}</p>
        <p className="mt-2 text-[12px] text-ui-muted">{error || "Solde virtuel de $10,000, conditions de marché réelles."}</p>
      </div>
    </div>
  );
}
