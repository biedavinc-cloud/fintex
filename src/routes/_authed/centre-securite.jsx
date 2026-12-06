import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { KeyRound, Laptop, LogOut, ShieldCheck } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, GhostButton, PrimaryButton } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/centre-securite")({
  head: () => ({ meta: [{ title: "Centre de sécurité · Fintex Capital" }] }),
  component: SecurityPage,
});

function describeDevice(agent) {
  if (!agent) return "Navigateur inconnu";
  const browser = /Edg\//.test(agent)
    ? "Microsoft Edge"
    : /Chrome\//.test(agent)
      ? "Google Chrome"
      : /Safari\//.test(agent)
        ? "Safari"
        : /Firefox\//.test(agent)
          ? "Firefox"
          : "Navigateur";
  const os = /Windows/.test(agent)
    ? "Windows"
    : /Mac OS X/.test(agent)
      ? "macOS"
      : /Android/.test(agent)
        ? "Android"
        : /iPhone|iPad/.test(agent)
          ? "iOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "Système inconnu";
  return `${browser} · ${os}`;
}

function SecurityPage() {
  const { user, logout } = useAuth();
  const [device, setDevice] = useState("Session actuelle");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined") setDevice(describeDevice(navigator.userAgent));
  }, []);

  const sendReset = async () => {
    if (!user?.email) return;
    setBusy(true);
    try {
      await base44.auth.resetPasswordRequest(user.email);
      toast.success("Lien de réinitialisation envoyé", {
        description: `Consultez la boîte ${user.email}.`,
      });
    } catch (error) {
      // The API never reveals whether the address exists.
      toast.success("Si un compte existe, un e-mail vient d'être envoyé.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow="Sécurité"
        title="Centre de sécurité"
        subtitle="Mot de passe, double authentification et sessions actives de votre compte."
        actions={<Badge tone="up">Connexion chiffrée TLS 1.3</Badge>}
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Mot de passe" subtitle="Réinitialisation par e-mail sécurisé">
          <div className="space-y-3">
            <p className="text-[11.5px] leading-relaxed text-[#9CA3AF]">
              Un lien de réinitialisation valable une heure sera envoyé à <span className="text-[#F9FAFB]">{user?.email}</span>.
              Choisissez ensuite un mot de passe d'au moins 12 caractères, unique à cette plateforme.
            </p>
            <PrimaryButton className="inline-flex items-center gap-2" onClick={sendReset} disabled={busy}>
              <KeyRound className="h-3.5 w-3.5" />
              {busy ? "Envoi…" : "Recevoir un lien de réinitialisation"}
            </PrimaryButton>
            <p className="text-[10px] text-[#6B7280]">
              Dernière connexion : session en cours · {device}
            </p>
          </div>
        </Panel>

        <Panel title="Double authentification" subtitle="Recommandée pour tout compte financé">
          <div className="space-y-3">
            <p className="text-[11.5px] leading-relaxed text-[#9CA3AF]">
              Ajoutez une seconde preuve d'identité à la connexion : application d'authentification (TOTP) ou code par
              SMS. Sans ce code, un mot de passe compromis ne suffit pas à accéder au compte.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/mfa"
                className="inline-flex items-center gap-2 bg-[#10B981] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Gérer la 2FA
              </Link>
              <Link
                to="/contact-support"
                className="border border-[#1F2937] px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Signaler un accès suspect
              </Link>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Sessions actives" subtitle="Appareils connectés à votre compte" bodyClassName="">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center border border-[#1F2937] bg-[#0B111C]">
                <Laptop className="h-3.5 w-3.5 text-[#10B981]" />
              </span>
              <div>
                <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{device}</p>
                <p className="text-[9.5px] text-[#6B7280]">Session actuelle · Limassol, Chypre</p>
              </div>
            </div>
            <Badge tone="up">Active</Badge>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2937] px-4 py-3">
            <p className="text-[10.5px] text-[#9CA3AF]">
              Une seule session est ouverte. La déconnexion invalide immédiatement votre jeton d'accès.
            </p>
            <GhostButton className="inline-flex items-center gap-2" onClick={() => logout()}>
              <LogOut className="h-3.5 w-3.5" /> Se déconnecter
            </GhostButton>
          </div>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {[
          ["Vérifiez l'URL", "fintexcapital.ae uniquement, cadenas visible dans la barre d'adresse."],
          ["Jamais vos identifiants", "Le support ne demande jamais votre mot de passe ni un code 2FA."],
          ["Déconnexion systématique", "Sur un appareil partagé, fermez toujours votre session."],
        ].map(([title, detail]) => (
          <div key={title} className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <p className="text-[11px] font-semibold text-[#F9FAFB]">{title}</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[#9CA3AF]">{detail}</p>
          </div>
        ))}
      </div>
    </AppShell>
  );
}