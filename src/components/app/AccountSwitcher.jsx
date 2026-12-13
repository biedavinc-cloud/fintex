import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, RotateCcw } from "lucide-react";
import { getTradingAccounts, resetDemoBalance, switchTradingAccount } from "@/lib/account-fns";
import { toast } from "@/lib/toast";

const money = (value) => `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Real / demo account selector (header of the client area). Switching reloads every view on the new account.
export default function AccountSwitcher() {
  const queryClient = useQueryClient();
  const { data, refetch } = useQuery({ queryKey: ["trading-accounts"], queryFn: () => getTradingAccounts(), staleTime: 15_000 });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const active = data?.active ?? "real";
  const current = active === "demo" ? data?.demo : data?.real;

  const choose = async (kind) => {
    if (busy) return;
    setOpen(false);
    if (kind === active && (kind === "real" ? data?.real : data?.demo)) return;
    setBusy(true);
    try {
      await switchTradingAccount({ data: { kind } });
      await queryClient.invalidateQueries();
      await refetch();
      toast.success(kind === "demo" ? "Compte démo activé : vous tradez avec un solde virtuel." : "Compte réel activé.");
    } catch (error) {
      toast.error(error?.message ?? "Changement de compte impossible.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    try {
      await resetDemoBalance();
      await queryClient.invalidateQueries();
      await refetch();
      toast.success("Solde démo réinitialisé à $10,000.");
    } catch (error) {
      toast.error(error?.message ?? "Réinitialisation impossible.");
    } finally {
      setBusy(false);
    }
  };

  const demo = active === "demo";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        className={`inline-flex h-8 items-center gap-2 border px-2.5 text-left transition-colors ${
          demo ? "border-[#F59E0B]/50 bg-[#F59E0B]/10" : "border-[#10B981]/40 bg-[#10B981]/10"
        }`}
      >
        <span className={`text-[9px] font-bold uppercase tracking-[0.14em] ${demo ? "text-[#F59E0B]" : "text-[#10B981]"}`}>
          {demo ? "Démo" : "Réel"}
        </span>
        <span className="hidden text-[11px] font-semibold tabular-nums text-ui-strong sm:inline">{current ? money(current.balance) : "—"}</span>
        <ChevronDown className={`h-3 w-3 text-ui-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-[260px] border border-ui-line bg-ui-panel shadow-xl">
          <p className="border-b border-ui-line px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-ui-subtle">Comptes de trading</p>
          {[
            { kind: "real", label: "Compte réel", hint: "Fonds déposés, retirables", account: data?.real, tone: "#10B981" },
            { kind: "demo", label: "Compte démo", hint: data?.demo ? "Solde virtuel d'entraînement" : "Ouvrir avec $10,000 virtuels", account: data?.demo, tone: "#F59E0B" },
          ].map((item) => (
            <button
              key={item.kind}
              type="button"
              role="menuitem"
              onClick={() => choose(item.kind)}
              className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-ui-raised"
            >
              <span>
                <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ui-strong">
                  <span className="h-1.5 w-1.5" style={{ backgroundColor: item.tone }} />
                  {item.label}
                </span>
                <span className="mt-0.5 block text-[10.5px] text-ui-subtle">{item.hint}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[11.5px] font-semibold tabular-nums text-ui-body">{item.account ? money(item.account.balance) : ""}</span>
                {active === item.kind && <Check className="h-3.5 w-3.5 text-[#10B981]" />}
              </span>
            </button>
          ))}
          {demo && (
            <button
              type="button"
              onClick={reset}
              className="flex w-full items-center gap-2 border-t border-ui-line px-3 py-2.5 text-[11px] font-semibold text-ui-muted hover:bg-ui-raised hover:text-ui-strong"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Réinitialiser le solde démo à $10,000
            </button>
          )}
        </div>
      )}
    </div>
  );
}
