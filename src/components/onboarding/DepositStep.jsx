import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { ArrowRight, Copy, Wallet } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { createDepositOrder, getFundsSettings, markOrderPaid } from "@/lib/payments-fns";
import { switchTradingAccount } from "@/lib/account-fns";
import { MIN_DEPOSIT, PROVIDERS, declarationCopy, isTronHash, providerLabel } from "@/lib/psp";
import { replaceOnPaste, stripInvisible } from "@/lib/payouts";
import { TIERS, tierOf, tierRank } from "@/lib/tiers";
import TierPicker from "@/components/funds/TierPicker";
import ProtectionOptIn from "@/components/funds/ProtectionOptIn";
import PaypalCardForm from "@/components/funds/PaypalCardForm";
import { formatMoney } from "@/lib/instruments";
import { Badge, GhostButton, PrimaryButton, TextField } from "@/components/app/ui";

const QUICK = [200, 500, 1000, 5000];

export default function DepositStep({ state, onSaved, onNext }) {
  const [provider, setProvider] = useState(PROVIDERS[0].id);
  const [amount, setAmount] = useState("500");
  const [protection, setProtection] = useState(null);
  const [firstDone, setFirstDone] = useState(true);
  const [protect, setProtect] = useState(false);
  const [order, setOrder] = useState(state.orders.find((item) => item.type === "deposit" && item.status !== "cancelled") ?? null);
  const [externalRef, setExternalRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [minDeposit, setMinDeposit] = useState(state.minDeposit ?? MIN_DEPOSIT);
  const [available, setAvailable] = useState(null);
  const [paypalApi, setPaypalApi] = useState(false);
  const providers = available ? PROVIDERS.filter((item) => available.includes(item.id)) : [];
  const currentTier = state.account?.tier ?? "Prime";
  const [tier, setTier] = useState(() => {
    try {
      const wanted = TIERS.find((item) => item.key === window.localStorage.getItem("fx_tier"));
      return wanted && tierRank(wanted.key) > tierRank(currentTier) ? wanted.key : tierOf(currentTier).key;
    } catch {
      return tierOf(currentTier).key;
    }
  });

  useEffect(() => {
    getFundsSettings()
      .then((settings) => {
        setMinDeposit(settings.min_deposit);
        setAvailable(settings.deposit_providers ?? []);
        setPaypalApi(Boolean(settings.paypal_api));
        setProtection(settings.protection ?? null);
        setFirstDone(Boolean(settings.first_deposit_done));
      })
      .catch(() => setAvailable([]));
  }, []);
  useEffect(() => {
    const min = tierOf(tier).minDeposit;
    setAmount((value) => String(Math.max(Number(value) || 0, min)));
  }, [tier]);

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
      const created = await createDepositOrder({ data: { amount: value, provider, tier, protection: protect } });
      if (created.checkout_url) {
        toast.success("Redirection vers la page de paiement sécurisée…");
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
    if (["usdt_trc20", "izichange_usdt"].includes(order.provider) && !isTronHash(externalRef)) {
      setError("Le hash d'une transaction TRON compte 64 caractères (chiffres et lettres a à f).");
      return;
    }
    setBusy(true);
    try {
      const updated = await markOrderPaid({ data: { orderId: order.id, externalRef: externalRef.trim() } });
      setOrder({ ...order, ...updated });
      await onSaved();
      if (updated?.status === "completed") toast.success("Transaction confirmée sur la blockchain : votre compte est crédité.");
      else if (["usdt_trc20", "izichange_usdt"].includes(order.provider)) {
        toast.message("Paiement déclaré : la transaction est vérifiée sur la blockchain, votre compte sera crédité dès sa confirmation.");
      } else toast.success("Paiement déclaré, validation par le desk en cours");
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
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">Étape 4 · Dépôt</p>
      <h1 className="mt-2 font-display text-[26px] font-bold leading-tight text-ui-strong">Alimentez votre compte</h1>
      <p className="mt-2 max-w-[600px] text-[12px] leading-relaxed text-ui-muted">
        Dépôt minimum {minDeposit} USD. Choisissez votre type de compte et votre moyen de paiement : PayUnit, PayPal et
        USDT sont crédités automatiquement dès la confirmation du paiement, le virement après vérification du desk.
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border border-[#F59E0B]/35 bg-[#F59E0B]/5 px-3.5 py-2.5">
        <p className="text-[11px] leading-relaxed text-ui-body">
          Pas encore prêt ? Entraînez-vous sans risque sur un compte démo crédité de $10,000 virtuels, puis revenez au réel
          à tout moment depuis le sélecteur de compte.
        </p>
        <button
          type="button"
          onClick={async () => {
            await switchTradingAccount({ data: { kind: "demo" } });
            window.location.assign("/terminal");
          }}
          className="shrink-0 border border-[#F59E0B]/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#F59E0B] hover:bg-[#F59E0B]/10"
        >
          Essayer le compte démo
        </button>
      </div>

      {!order ? (
        <>
          <div className="mt-5">
            <TierPicker value={tier} current={currentTier} onChange={(item) => setTier(item.key)} light />
          </div>
          {available && !providers.length && (
            <p className="mt-4 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2 text-[11px] text-[#B45309] dark:text-[#FCD34D]">
              Aucun moyen de dépôt n'est disponible pour le moment. Contactez le support.
            </p>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {providers.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setProvider(item.id)}
                className={`border px-3.5 py-3 text-left transition-colors ${
                  provider === item.id
                    ? "border-[#10B981]/60 bg-[#10B981]/10"
                    : "border-ui-line bg-ui-panel hover:border-ui-line2"
                }`}
              >
                <p className="text-[12px] font-semibold text-ui-strong">{item.label}</p>
                <p className="mt-0.5 text-[9.5px] uppercase tracking-[0.1em] text-ui-subtle">{item.tag}</p>
                <p className="mt-1.5 text-[10px] leading-snug text-ui-muted">{item.note}</p>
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
                      : "border-ui-line text-ui-muted hover:text-ui-strong"
                  }`}
                >
                  ${formatMoney(value, 0)}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 max-w-[520px]">
            <ProtectionOptIn protection={protection} firstDepositDone={firstDone} amount={amount} checked={protect} onChange={setProtect} />
          </div>

          {error && <p className="mt-3 text-[11px] text-[#EF4444]">{error}</p>}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" onClick={create} disabled={busy || !providers.length} className="inline-flex items-center gap-2">
              {busy ? "Création…" : ["payunit", "korapay", "zota", "cpay"].includes(provider) || (provider === "paypal_checkout" && paypalApi) ? "Payer maintenant" : "Générer les instructions"}
              {!busy && <ArrowRight className="h-3.5 w-3.5" />}
            </PrimaryButton>
            <p className="text-[10px] text-ui-subtle">Aucun frais de dépôt · crédit en USD.</p>
          </div>
        </>
      ) : (
        <div className="mt-5 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
          <div className="border border-ui-line bg-ui-panel">
            <div className="flex items-center justify-between border-b border-ui-line px-4 py-2.5">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Instructions de paiement</p>
              <Badge tone={order.status === "completed" ? "up" : order.status === "awaiting_review" ? "info" : "warn"}>
                {order.status === "completed" ? "Crédité" : order.status === "awaiting_review" ? "En validation" : "En attente"}
              </Badge>
            </div>
            <div className="space-y-3 px-4 py-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[10.5px] text-ui-subtle">Montant</span>
                <span className="tnum text-[16px] font-semibold text-ui-strong">${formatMoney(order.amount)}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[10.5px] text-ui-subtle">Moyen</span>
                <span className="text-[11px] text-ui-strong">{providerLabel(order.provider)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] text-ui-subtle">Référence</span>
                <button type="button" onClick={() => copy(order.reference)} className="flex items-center gap-1 text-[11px] font-semibold text-[#10B981]">
                  {order.reference} <Copy className="h-3 w-3" />
                </button>
              </div>
              <pre className="whitespace-pre-wrap border border-ui-line bg-ui-inset px-3 py-2.5 font-body text-[10.5px] leading-relaxed text-ui-muted">
                {String(order.instructions ?? "").split("\n").map((line, index) => (
              <span key={index} className="block">{line}</span>
            ))}
              </pre>
            </div>
          </div>

          {order.paypal_card && order.status === "pending" ? (
            <div className="border border-ui-line bg-ui-panel">
              <PaypalCardForm
                order={order}
                onPaid={async () => {
                  setOrder({ ...order, status: "completed" });
                  toast.success("Paiement confirmé : votre compte est crédité.");
                  await onSaved();
                }}
              />
            </div>
          ) : (
          <div className="border border-ui-line bg-ui-panel px-4 py-3">
            <p className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
              <Wallet className="h-3 w-3" /> Déclarer mon paiement
            </p>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-ui-muted">
              {declarationCopy(order.provider).help}
            </p>
            <div className="mt-2.5">
              <TextField
                label={declarationCopy(order.provider).label}
                value={externalRef}
                onChange={(event) => setExternalRef(stripInvisible(event.target.value, { compact: declarationCopy(order.provider).compact }))}
                onPaste={replaceOnPaste(setExternalRef, { compact: declarationCopy(order.provider).compact, valid: isTronHash })}
                placeholder={declarationCopy(order.provider).placeholder}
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
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-ui-line pt-4">
        {state.funded || order ? (
          <GhostButton type="button" onClick={onNext} className="inline-flex items-center gap-2">
            Terminer <ArrowRight className="h-3.5 w-3.5" />
          </GhostButton>
        ) : (
          <Link
            to="/tableau-bord"
            className="inline-flex items-center gap-2 border border-ui-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ui-muted hover:text-ui-strong"
          >
            Passer cette étape <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
        <p className="text-[10px] text-ui-subtle">
          Le dépôt est optionnel pour finaliser votre dossier, mais nécessaire pour passer des ordres. Vous pourrez
          déposer à tout moment depuis « Dépôts &amp; retraits ».
        </p>
      </div>
    </div>
  );
}