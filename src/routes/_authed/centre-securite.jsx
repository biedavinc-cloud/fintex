import { t } from "@/i18n/core";
import { uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { KeyRound, Laptop, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { changePassword, listMySessions, signOutEverywhere } from "@/lib/auth-fns";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, GhostButton, PrimaryButton, TextField } from "@/components/app/ui";
import { errorMessage } from "@/components/auth/parts";

export const Route = createFileRoute("/_authed/centre-securite")({
  head: () => ({ meta: [{ title: t("Centre de sécurité · Fintex Capital") }] }),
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

const formatDate = (value) =>
  value ? new Date(value).toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" }) : "—";

function SecurityPage() {
  const { user, logout } = useAuth();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [sessions, setSessions] = useState([]);
  const [busy, setBusy] = useState(null);

  const loadSessions = useCallback(async () => {
    setSessions(await listMySessions());
  }, []);

  useEffect(() => {
    loadSessions().catch(() => {});
  }, [loadSessions]);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submitPassword = async (event) => {
    event.preventDefault();
    if (form.next !== form.confirm) {
      toast.error("Les nouveaux mots de passe ne correspondent pas.");
      return;
    }
    setBusy("password");
    try {
      await changePassword({ data: { current: form.current, next: form.next } });
      setForm({ current: "", next: "", confirm: "" });
      toast.success("Mot de passe modifié", { description: "Vos autres sessions ont été fermées." });
      await loadSessions();
    } catch (error) {
      toast.error(errorMessage(error, "Modification impossible"));
    } finally {
      setBusy(null);
    }
  };

  const closeOthers = async () => {
    setBusy("sessions");
    try {
      await signOutEverywhere();
      toast.success("Les autres sessions ont été fermées");
      await loadSessions();
    } catch (error) {
      toast.error(errorMessage(error, "Action impossible"));
    } finally {
      setBusy(null);
    }
  };

  const others = sessions.filter((session) => !session.current).length;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Sécurité"
        title="Centre de sécurité"
        subtitle="Mot de passe et sessions actives de votre compte."
        actions={<Badge tone="up">Connexion chiffrée</Badge>}
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Mot de passe" subtitle={`Compte ${user?.email ?? ""}`}>
          <form className="space-y-2.5" onSubmit={submitPassword}>
            <TextField label="Mot de passe actuel" type="password" autoComplete="current-password" value={form.current} onChange={set("current")} required />
            <TextField
              label="Nouveau mot de passe"
              type="password"
              autoComplete="new-password"
              value={form.next}
              onChange={set("next")}
              hint="8 caractères minimum, avec des lettres et des chiffres. Unique à cette plateforme."
              required
              minLength={8}
            />
            <TextField label="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} required />
            <PrimaryButton type="submit" className="inline-flex items-center gap-2" disabled={busy === "password"}>
              <KeyRound className="h-3.5 w-3.5" />
              {busy === "password" ? "Enregistrement…" : "Changer le mot de passe"}
            </PrimaryButton>
          </form>
        </Panel>

        <Panel title="Bonnes pratiques" subtitle="Protégez l'accès à vos fonds">
          <div className="space-y-3">
            <p className="text-[11.5px] leading-relaxed text-[#9CA3AF]">
              Changer de mot de passe ferme automatiquement toutes vos autres sessions. Si vous remarquez une session que
              vous ne reconnaissez pas, fermez-la et contactez le desk.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/contact-support"
                className="inline-flex items-center gap-2 bg-[#10B981] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Signaler un accès suspect
              </Link>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Sessions actives" subtitle="Appareils connectés à votre compte" bodyClassName="">
          {sessions.map((session, index) => (
            <div key={`${session.created_at}-${index}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center border border-[#1F2937] bg-[#0B111C]">
                  <Laptop className="h-3.5 w-3.5 text-[#10B981]" />
                </span>
                <div>
                  <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{describeDevice(session.user_agent)}</p>
                  <p className="text-[9.5px] text-[#6B7280]">
                    Ouverte le {formatDate(session.created_at)}
                    {session.ip ? ` · IP ${session.ip}` : ""}
                  </p>
                </div>
              </div>
              {session.current ? <Badge tone="up">Cet appareil</Badge> : <Badge tone="neutral">Active</Badge>}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <p className="text-[10.5px] text-[#9CA3AF]">
              {others ? `${others} autre(s) session(s) ouverte(s).` : "Aucune autre session ouverte."}
            </p>
            <div className="flex gap-2">
              {others > 0 && (
                <GhostButton onClick={closeOthers} disabled={busy === "sessions"}>
                  Fermer les autres sessions
                </GhostButton>
              )}
              <GhostButton className="inline-flex items-center gap-2" onClick={() => logout()}>
                <LogOut className="h-3.5 w-3.5" /> Se déconnecter
              </GhostButton>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {[
          ["Vérifiez l'URL", "Connectez-vous uniquement depuis l'adresse officielle, cadenas visible dans la barre d'adresse."],
          ["Jamais vos identifiants", "Le support ne demande jamais votre mot de passe."],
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
