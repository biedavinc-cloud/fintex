import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Loader2, ShieldAlert, ShieldCheck, UserPlus, UserX } from "lucide-react";
import { inviteStaff, listStaff, removeStaff, setStaffRole } from "@/lib/staff-fns";
import { resetStaffMfa } from "@/lib/staff-mfa-fns";
import { SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/equipe")({
  head: () => ({ meta: [{ title: t("Équipe & rôles · Back-office Fintex") }] }),
  component: TeamPage,
});

const ROLES = [
  { id: "super_admin", label: "Super administrateur" },
  { id: "admin", label: "Administrateur" },
  { id: "finance", label: "Finance" },
  { id: "compliance", label: "Conformité" },
  { id: "support", label: "Support" },
];

const roleLabel = (id) => ROLES.find((role) => role.id === id)?.label ?? "Administrateur";

function TeamPage() {
  const [data, setData] = useState(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("support");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setData(await listStaff());
  }, []);

  useEffect(() => {
    load().catch(() => setData({ staff: [], super_admins: 0, can_manage: false, my_role: null }));
  }, [load]);

  const changeRole = async (member, staff_role) => {
    setBusy(member.id);
    try {
      await setStaffRole({ data: { userId: member.id, staff_role } });
      toast.success(`${member.email} · ${roleLabel(staff_role)}`);
      await load();
    } catch (error) {
      toast.error(error?.message || "Modification refusée");
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (member) => {
    setBusy(member.id);
    try {
      await removeStaff({ data: { userId: member.id } });
      toast.success("Accès back-office retiré");
      await load();
    } catch (error) {
      toast.error(error?.message || "Retrait refusé");
    } finally {
      setBusy(null);
    }
  };

  const [inviteLink, setInviteLink] = useState("");

  const invite = async () => {
    if (!email.includes("@")) {
      toast.error("Adresse e-mail invalide");
      return;
    }
    setBusy("invite");
    try {
      const result = await inviteStaff({ data: { email: email.trim(), staff_role: role } });
      if (result.link) {
        setInviteLink(result.link);
        toast.success("Compte créé : transmettez le lien d'invitation au nouveau membre");
      } else {
        toast.success(result.invited ? "Invitation envoyée par e-mail" : "Compte existant promu administrateur");
      }
      setEmail("");
      await load();
    } catch (error) {
      toast.error(error?.message || "Invitation impossible");
    } finally {
      setBusy(null);
    }
  };

  if (!data) {
    return (
      <div className="grid place-items-center py-24">
        <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
      </div>
    );
  }

  const inviteBanner = inviteLink ? (
    <div className="mt-3 border border-[#C8A96A]/40 bg-[#C8A96A]/10 px-3 py-2 text-[11px] text-[#F9FAFB]">
      <p className="font-semibold">Lien d'invitation (valable 7 jours, à usage unique)</p>
      <p className="mt-1 break-all font-mono text-[10.5px] text-[#C8A96A]">{inviteLink}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(inviteLink).then(() => toast.success("Lien copié"))}
          className="border border-[#1F2937] px-2 py-1 text-[10px] uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB]"
        >
          Copier
        </button>
        <button type="button" onClick={() => setInviteLink("")} className="px-2 py-1 text-[10px] uppercase tracking-[0.1em] text-[#6B7280]">
          Masquer
        </button>
      </div>
    </div>
  ) : null;

  const locked = (member) => member.staff_role === "super_admin" && data.super_admins <= 2;

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Gouvernance</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Équipe & rôles</h1>
      <p className="mt-1 max-w-[660px] text-[11px] leading-relaxed text-[#9CA3AF]">
        {data.super_admins} super administrateur(s) actif(s). La plateforme conserve toujours au moins deux super
        administrateurs : leur rétrogradation et leur retrait sont bloqués tant que ce seuil est atteint.
      </p>

      {!data.can_manage && (
        <div className="mt-3 flex items-start gap-2 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <p className="text-[11px] leading-relaxed text-[#FDE68A]">
            Vous consultez cette page avec le rôle « {roleLabel(data.my_role)} ». Seul un super administrateur peut
            modifier l'équipe.
          </p>
        </div>
      )}

      {data.can_manage && (
        <section className="mt-3 border border-[#1F2937] bg-[#111827] px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Ajouter un membre</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
            <TextField
              label="E-mail professionnel"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="prenom@fintexcapital.ae"
            />
            <SelectField label="Rôle" value={role} onChange={(event) => setRole(event.target.value)}>
              {ROLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </SelectField>
            <button
              type="button"
              onClick={invite}
              disabled={busy === "invite"}
              className="flex h-[34px] items-center justify-center gap-1.5 bg-[#10B981] px-4 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#04140D] disabled:opacity-50"
            >
              {busy === "invite" ? <Loader2 className="h-3 w-3 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
              Inviter
            </button>
          </div>
          <p className="mt-2 text-[10px] text-[#6B7280]">
            L'invitation donne l'accès au back-office. Un compte client existant est promu sans nouvelle invitation.
          </p>
          {inviteBanner}
        </section>
      )}

      <section className="mt-3 border border-[#1F2937] bg-[#111827]">
        <div className="flex items-center justify-between border-b border-[#1F2937] px-4 py-2.5">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
            Membres du back-office
          </p>
          <p className="text-[10px] text-[#6B7280]">{data.staff.length} compte(s)</p>
        </div>
        <div className="divide-y divide-[#1F2937]">
          {data.staff.map((member) => (
            <div key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-[190px] flex-1">
                <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#F9FAFB]">
                  {member.staff_role === "super_admin" && <ShieldCheck className="h-3.5 w-3.5 text-[#C8A96A]" />}
                  {member.email}
                  {member.is_self && (
                    <span className="border border-[#1F2937] px-1.5 py-0.5 text-[8.5px] uppercase tracking-[0.1em] text-[#6B7280]">
                      vous
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-[10px] text-[#6B7280]">
                  {member.full_name || "—"} · {roleLabel(member.staff_role)}
                </p>
              </div>

              <select
                value={member.staff_role}
                onChange={(event) => changeRole(member, event.target.value)}
                disabled={!data.can_manage || locked(member) || busy === member.id}
                className="border border-[#1F2937] bg-[#0B111C] px-2 py-1.5 text-[11px] text-[#F9FAFB] disabled:opacity-40"
              >
                {ROLES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>

              <span
                className={`border px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] ${
                  member.mfa_enrolled ? "border-[#10B981]/40 text-[#10B981]" : "border-[#F59E0B]/40 text-[#F59E0B]"
                }`}
              >
                {member.mfa_enrolled ? "2FA active" : "2FA à configurer"}
              </span>
              {data.can_manage && member.mfa_enrolled && !member.is_self && (
                <button
                  type="button"
                  onClick={async () => {
                    setBusy(member.id);
                    try {
                      await resetStaffMfa({ data: { userId: member.id } });
                      toast.success(`${member.email} · authentificateur réinitialisé`);
                      await load();
                    } catch (err) {
                      toast.error(err?.message || "Réinitialisation impossible");
                    } finally {
                      setBusy(null);
                    }
                  }}
                  disabled={busy === member.id}
                  className="border border-[#1F2937] px-2 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-30"
                >
                  Réinitialiser 2FA
                </button>
              )}
              <button
                type="button"
                onClick={() => revoke(member)}
                disabled={!data.can_manage || locked(member) || member.is_self || busy === member.id}
                className="flex items-center gap-1 border border-[#1F2937] px-2 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] transition-colors hover:border-[#EF4444]/40 hover:text-[#EF4444] disabled:opacity-30"
              >
                <UserX className="h-3 w-3" /> Retirer
              </button>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-3 text-[10px] leading-relaxed text-[#6B7280]">
        Rôles : super administrateur (gouvernance), administrateur (back-office complet), finance (paiements et bonus),
        conformité (KYC et contrôle des trades), support (tickets et notifications).
      </p>
    </div>
  );
}