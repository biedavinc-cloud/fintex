import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { getStaffMfa, verifyStaffMfa } from "@/lib/staff-mfa-fns";
import { logout } from "@/lib/auth-fns";

export const Route = createFileRoute("/_authed/verification-staff")({
  head: () => ({ meta: [{ title: t("Vérification en deux étapes · Fintex Capital") }] }),
  component: StaffMfaPage,
});

// Second factor of the back-office: enrollment of an authenticator app on first sign-in, then a 6-digit code at
// every sign-in. The admin rights of the session only exist once this page has accepted a code.
function StaffMfaPage() {
  const { user } = Route.useRouteContext();
  const [state, setState] = useState(null);
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.role !== "staff_pending_mfa" && user?.role !== "admin") return;
    getStaffMfa()
      .then(async (result) => {
        setState(result);
        if (result.uri) {
          const QRCode = (await import("qrcode")).default;
          setQr(await QRCode.toDataURL(result.uri, { margin: 1, width: 220, color: { dark: "#0B111C", light: "#FFFFFF" } }));
        }
      })
      .catch((err) => setError(err?.message || "Chargement impossible"));
  }, [user?.role]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await verifyStaffMfa({ data: { code: code.replace(/\s/g, "") } });
      // Hard reload: the session now carries the back-office rights.
      window.location.href = "/admin";
    } catch (err) {
      setError(err?.message || "Code incorrect");
      setBusy(false);
    }
  };

  const signOut = async () => {
    await logout();
    window.location.href = "/login";
  };

  if (user?.role !== "staff_pending_mfa" && user?.role !== "admin") {
    return (
      <div className="grid min-h-screen place-items-center bg-[#090D16] px-4 text-center text-[12px] text-[#9CA3AF]">
        Cette page est réservée à l'équipe Fintex.
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#090D16] px-4 py-10">
      <div className="w-full max-w-[440px] border border-[#1F2937] bg-[#111827] p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#C8A96A]" />
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C8A96A]">Accès back-office sécurisé</p>
        </div>
        <h1 className="mt-3 font-display text-[20px] font-bold text-[#F9FAFB]">Vérification en deux étapes</h1>

        {!state && !error && <Loader2 className="mt-6 h-5 w-5 animate-spin text-[#9CA3AF]" />}

        {state && !state.enrolled && (
          <div className="mt-3 space-y-3 text-[11.5px] leading-relaxed text-[#9CA3AF]">
            <p>
              Première connexion : installez une application d'authentification (Google Authenticator, Microsoft
              Authenticator, 1Password…) et scannez ce QR code. Ce code sera demandé à chaque connexion au back-office.
            </p>
            {qr && <img src={qr} alt="QR code" className="mx-auto h-[200px] w-[200px] bg-white p-2" />}
            <div className="border border-[#1F2937] bg-[#0B111C] px-3 py-2">
              <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#6B7280]">Ou saisissez cette clé</p>
              <p className="tnum mt-1 break-all font-mono text-[12px] text-[#F9FAFB]">{state.secret?.replace(/(.{4})/g, "$1 ").trim()}</p>
            </div>
          </div>
        )}

        {state?.enrolled && (
          <p className="mt-3 text-[11.5px] leading-relaxed text-[#9CA3AF]">
            Saisissez le code à 6 chiffres affiché par votre application d'authentification.
          </p>
        )}

        {state && (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <label className="block">
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Code à 6 chiffres</span>
              <div className="mt-1 flex items-center gap-2 border border-[#1F2937] bg-[#0B111C] px-3">
                <KeyRound className="h-4 w-4 text-[#6B7280]" />
                <input
                  id="staff-mfa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={7}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/[^\d ]/g, ""))}
                  className="tnum w-full bg-transparent py-2.5 text-[18px] tracking-[0.3em] text-[#F9FAFB] focus:outline-none"
                  placeholder="000000"
                />
              </div>
            </label>
            {error && <p className="text-[11px] text-[#F87171]">{error}</p>}
            <button
              type="submit"
              disabled={busy || code.replace(/\s/g, "").length !== 6}
              className="w-full bg-[#C8A96A] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#1A1407] disabled:opacity-50"
            >
              {busy ? "…" : state.enrolled ? "Vérifier" : "Activer et continuer"}
            </button>
          </form>
        )}
        {error && !state && <p className="mt-4 text-[11px] text-[#F87171]">{error}</p>}

        <button type="button" onClick={signOut} className="mt-5 inline-flex items-center gap-1.5 text-[10.5px] text-[#6B7280] hover:text-[#F9FAFB]">
          <LogOut className="h-3.5 w-3.5" /> Se déconnecter
        </button>
        <p className="mt-3 text-[10px] leading-relaxed text-[#4B5563]">
          Téléphone perdu ? Un super administrateur peut réinitialiser votre authentificateur depuis Équipe &amp; rôles.
        </p>
      </div>
    </div>
  );
}
