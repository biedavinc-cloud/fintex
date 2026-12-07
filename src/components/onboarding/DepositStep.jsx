import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { ArrowRight, Copy, Wallet } from "lucide-react";
import { createDepositOrder, getFundsSettings, markOrderPaid } from "@/lib/payments-fns";
import { MIN_DEPOSIT, PROVIDERS, providerLabel } from "@/lib/psp";
import { formatMoney } from "@/lib/instruments";
import { Badge, GhostButton, PrimaryButton, TextField } from "@/components/app/ui";

const QUICK = [100, 500, 1000, 5000];

export default function DepositStep({ state, onSaved, onNext }) {
  const [provider, setProvider] = useState(PROVIDERS[0].id);
  const [amount, setAmount] = useState("500");
  const [order, setOrder] = useState(state.orders.find((item) => item.type === "deposit" && item.status !== "cancelled") ?? null);
  const [externalRef, setExternalRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [minDeposit, setMinDeposit] = useState(state.minDeposit ?? MIN_DEPOSIT);
  const [disabledProviders, setDisabledProviders] = useState(state.disabledProviders ?? []);
  const providers = PROVIDERS.filter((item) => !disabledProviders.includes(item.id));

  useEffect(() => {
    getFundsSettings()
      .then((settings) => {
        setMinDeposit(settings.min_deposit);
        setDisabledProviders(settings.disabled_providers ?? []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (providers.length && !providers.some((item) => item.id === provider)) setProvider(providers[0].id);
  }, [providers, provider]);

  const create = async () => {
    setError("");
    const value = Number(amount);
    if (!value || value < minDeposit) {
      setError(`Le dépôt minimum est de ${minDeposit} USD.`);
      return;
    }
    setBusy(true);
    try {
      const created = await createDepositOrder({ data: { amount: value, provider } });
      if (created.checkout_url) {
        toast.success("Redirection vers la page de paiement sécurisée PayUnit…");
        window.location.assign(created.checkout_url);
        return;
      }
      setOrder(created);
      await onSaved();
      toast.success("Demande de dépôt enregistrée");
    } catch (err) {
      setError(err?.message || "Demande refusée");
    } finally {
      setBusy(false);
    }
  };

  const declare = async () => {
    setError("");
    if (!order || externalRef.trim().length < 3) {
      setError("Indiquez la référence de votre transaction (hash ou identifiant PSP).");
      return;
    }
    setBusy(true);
    try {
      const updated = await markOrderPaid({ data: { orderId: order.id, externalRef: externalRef.trim() } });
      setOrder({ ...order, ...updated });
      await onSaved();
      toast.success("Paiement déclaré, validation par le desk en cours");
    } catch (err) {
      setError(err?.message || "Déclaration impossible");
    } finally {
      setBusy(false);
    }
  };

  const copy = (value) => {
    navigator.clipboard?.writeText(value);
    toast.success("Copié");
  };

  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">Étape 3 · Dépôt</p>
      <h1 className="mt-2 font-display text-[26px] font-bold leading-tight text-[#F9FAFB]">Alimentez votre compte</h1>
      <p className="mt-2 max-w-[600px] text-[12px] leading-relaxed text-[#9CA3AF]">
        Dépôt minimum {minDeposit} USD. Choisissez votre moyen de paiement, envoyez les fonds puis déclarez la
        transaction : le desk crédite votre compte après vérification.
      </p>

      {!order ? (
        <>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {providers.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setProvider(item.id)}
                className={`border px-3.5 py-3 text-left transition-colors ${
                  provider === item.id
                    ? "border-[#10B981]/60 bg-[#10B981]/10"
                    : "border-[#1F2937] bg-[#111827] hover:border-[#374151]"
                }`}
              >
                <p className="text-[12px] font-semibold text-[#F9FAFB]">{item.label}</p>
                <p className="mt-0.5 text-[9.5px] uppercase tracking-[0.1em] text-[#6B7280]">{item.tag}</p>
                <p className="mt-1.5 text-[10px] leading-snug text-[#9CA3AF]">{item.note}</p>
              </button>
            ))}
          </div>

          <div className="mt-4 max-w-[320px]">
            <TextField
              label="Montant (USD)"
              type="number"
              min={minDeposit}
              step="10"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <div className="mt-1.5 grid grid-cols-4 gap-1">
              {QUICK.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String(value))}
                  className={`border py-1.5 text-[10px] font-semibold ${
                    Number(amount) === value
                      ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]"
                      : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                  }`}
                >
                  ${formatMoney(value, 0)}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="mt-3 text-[11px] text-[#EF4444]">{error}</p>}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" onClick={create} disabled={busy} className="inline-flex items-center gap-2">
              {busy ? "Création…" : "Générer les instructions"}
              {!busy && <ArrowRight className="h-3.5 w-3.5" />}
            </PrimaryButton>
            <p className="text-[10px] text-[#6B7280]">Aucun frais de dépôt · crédit en USD.</p>
          </div>
        </>
      ) : (
        <div className="mt-5 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
          <div className="border border-[#1F2937] bg-[#111827]">
            <div className="flex items-center justify-between border-b border-[#1F2937] px-4 py-2.5">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Instructions de paiement</p>
              <Badge tone={order.status === "completed" ? "up" : order.status === "awaiting_review" ? "info" : "warn"}>
                {order.status === "completed" ? "Crédité" : order.status === "awaiting_review" ? "En validation" : "En attente"}
              </Badge>
            </div>
            <div className="space-y-3 px-4 py-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[10.5px] text-[#6B7280]">Montant</span>
                <span className="tnum text-[16px] font-semibold text-[#F9FAFB]">${formatMoney(order.amount)}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[10.5px] text-[#6B7280]">Moyen</span>
                <span className="text-[11px] text-[#F9FAFB]">{providerLabel(order.provider)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] text-[#6B7280]">Référence</span>
                <button type="button" onClick={() => copy(order.reference)} className="flex items-center gap-1 text-[11px] font-semibold text-[#10B981]">
                  {order.reference} <Copy className="h-3 w-3" />
                </button>
              </div>
              <pre className="whitespace-pre-wrap border border-[#1F2937] bg-[#0B111C] px-3 py-2.5 font-body text-[10.5px] leading-relaxed text-[#9CA3AF]">
                {order.instructions}
              </pre>
            </div>
          </div>

          <div className="border border-[#1F2937] bg-[#111827] px-4 py-3">
            <p className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
              <Wallet className="h-3 w-3" /> Déclarer mon paiement
            </p>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#9CA3AF]">
              Une fois le transfert effectué, collez la référence (hash USDT, identifiant PayUnit ou PayPal) pour
              accélérer la validation.
            </p>
            <div className="mt-2.5">
              <TextField
                label="Référence de la transaction"
                value={externalRef}
                onChange={(event) => setExternalRef(event.target.value)}
                placeholder="0x… / PP-… / PU-…"
              />
            </div>
            {error && <p className="mt-2 text-[11px] text-[#EF4444]">{error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <PrimaryButton type="button" onClick={declare} disabled={busy || order.status !== "pending"}>
                {order.status === "pending" ? (busy ? "Envoi…" : "J'ai effectué le paiement") : "Déclaration reçue"}
              </PrimaryButton>
              <GhostButton type="button" onClick={() => setOrder(null)}>
                Nouveau dépôt
              </GhostButton>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#1F2937] pt-4">
        <GhostButton type="button" onClick={onNext} className="inline-flex items-center gap-2" disabled={!state.funded && !order}>
          Continuer vers le questionnaire <ArrowRight className="h-3.5 w-3.5" />
        </GhostButton>
        <p className="text-[10px] text-[#6B7280]">
          Le questionnaire d'adéquation est obligatoire avant votre premier ordre.
        </p>
      </div>
    </div>
  );
}