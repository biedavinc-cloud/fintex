import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import OrderProgress, { clientStatus } from "@/components/funds/OrderProgress";
import { createFileRoute, Link } from "@tanstack/react-router";
import PaypalCardForm from "@/components/funds/PaypalCardForm";
import { toast } from "@/lib/toast";
import { Copy, ExternalLink } from "lucide-react";
import {
  cancelMyOrder,
  checkMyPayunitOrder,
  createDepositOrder,
  createWithdrawalOrder,
  getFundsSettings,
  listMyOrders,
  markOrderPaid,
} from "@/lib/payments-fns";
import { MIN_DEPOSIT, MIN_WITHDRAWAL, PROVIDERS, WITHDRAWAL_PROVIDERS, declarationCopy, isTronHash, providerLabel } from "@/lib/psp";
import { TIERS, tierOf, tierRank } from "@/lib/tiers";
import TierPicker from "@/components/funds/TierPicker";
import ProtectionOptIn from "@/components/funds/ProtectionOptIn";
import PayoutDetailsForm from "@/components/funds/PayoutDetailsForm";
import { PAYOUT_METHODS, replaceOnPaste, stripInvisible, validatePayout } from "@/lib/payouts";
import { bonusLabel } from "@/lib/bonus";
import { bonusState, wageringLabel } from "@/lib/wagering";
import { useTradingState } from "@/hooks/useTradingState";
import { useOnboarding } from "@/hooks/useOnboarding";
import { formatMoney } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge, DangerButton, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/gestion-fonds")({
  head: () => ({ meta: [{ title: t("Dépôts & retraits · Fintex Capital") }] }),
  component: FundsPage,
});

const QUICK = [200, 500, 1000, 5000];


function FundsPage() {
  const { account, transactions, reload: reloadTrading } = useTradingState();
  const { state: onboarding, reload: reloadOnboarding } = useOnboarding();
  const [orders, setOrders] = useState([]);
  const [provider, setProvider] = useState(PROVIDERS[0].id);
  const [withdrawProvider, setWithdrawProvider] = useState("usdt_trc20");
  const [amount, setAmount] = useState("500");
  const [protect, setProtect] = useState(false);
  const [created, setCreated] = useState(null);
  const [externalRef, setExternalRef] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("100");
  const [payoutDetails, setPayoutDetails] = useState({});
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [limits, setLimits] = useState({
    min_deposit: MIN_DEPOSIT,
    min_withdrawal: MIN_WITHDRAWAL,
    welcome_bonus_enabled: false,
    welcome_bonus_percent: 0,
    welcome_bonus_crypto_percent: 0,
  });

  const loadOrders = useCallback(async () => {
    setOrders(await listMyOrders());
  }, []);

  useEffect(() => {
    loadOrders().catch(() => {});
  }, [loadOrders]);

  useEffect(() => {
    getFundsSettings()
      .then(setLimits)
      .catch(() => {});
  }, []);

  const disabled = limits.disabled_providers ?? [];
  const depositProviders = limits.deposit_providers
    ? PROVIDERS.filter((item) => limits.deposit_providers.includes(item.id))
    : [];
  const currentTier = account?.tier ?? "Prime";
  const [tier, setTier] = useState(null);
  useEffect(() => {
    if (tier || !account) return;
    let wanted = null;
    try {
      wanted = window.localStorage.getItem("fx_tier");
    } catch {
      wanted = null;
    }
    const pick = TIERS.find((item) => item.key === wanted);
    setTier(pick && tierRank(pick.key) > tierRank(currentTier) ? pick.key : tierOf(currentTier).key);
    if (pick && tierRank(pick.key) > tierRank(currentTier)) setAmount((value) => String(Math.max(Number(value) || 0, pick.minDeposit)));
  }, [account, tier, currentTier]);
  const withdrawalProviders = PROVIDERS.filter((item) => WITHDRAWAL_PROVIDERS.includes(item.id) && !disabled.includes(item.id));

  useEffect(() => {
    if (depositProviders.length && !depositProviders.some((item) => item.id === provider)) setProvider(depositProviders[0].id);
    if (withdrawalProviders.length && !withdrawalProviders.some((item) => item.id === withdrawProvider)) {
      setWithdrawProvider(withdrawalProviders[0].id);
    }
  }, [depositProviders, withdrawalProviders, provider, withdrawProvider]);

  const refreshAll = async () => {
    await Promise.all([loadOrders(), reloadTrading(), reloadOnboarding()]);
  };

  const deposits = transactions.filter((tx) => tx.type === "deposit" && tx.status === "completed").reduce((sum, tx) => sum + tx.amount, 0);
  const withdrawals = transactions.filter((tx) => tx.type === "withdrawal" && tx.status === "completed").reduce((sum, tx) => sum + tx.amount, 0);
  const bonusInfo = bonusState(account);
  const kycApproved = onboarding?.profile?.kyc_status === "approved";
  const kycStarted = onboarding?.profile?.kyc_status && onboarding.profile.kyc_status !== "not_started";

  // Back from the PayUnit checkout: confirm the payment with PayUnit right away.
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const orderId = search.get("psp") || search.get("payunit") || search.get("paypal");
    if (!orderId) return;
    if (search.get("cancel")) {
      window.history.replaceState(null, "", window.location.pathname);
      toast.message("Paiement annulé : vous pouvez réessayer à tout moment depuis « Mes demandes ».");
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    checkMyPayunitOrder({ data: { orderId } })
      .then((result) => {
        if (result.status === "completed") toast.success("Paiement confirmé : votre compte est crédité.");
        else if (result.status === "cancelled") toast.error("Le paiement a échoué ou a été annulé.");
        else toast.message("Paiement en cours de confirmation. Votre compte sera crédité automatiquement.");
        return refreshAll();
      })
      .catch((err) => toast.error(err?.message || "Vérification impossible"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createDeposit = async () => {
    setError("");
    const value = Number(amount);
    if (!value || value < limits.min_deposit) {
      setError(`Le dépôt minimum est de ${limits.min_deposit} USD.`);
      return;
    }
    setBusy("deposit");
    try {
      const order = await createDepositOrder({ data: { amount: value, provider, tier: tier ?? undefined, protection: protect } });
      if (order.checkout_url) {
        toast.success("Redirection vers la page de paiement sécurisée…");
        window.location.assign(order.checkout_url);
        return;
      }
      setCreated(order);
      await refreshAll();
      toast.success("Instructions de dépôt générées");
    } catch (err) {
      setError(err?.message || "Demande refusée");
    } finally {
      setBusy(null);
    }
  };

  const declarePaid = async () => {
    setError("");
    if (!created || externalRef.trim().length < 3) {
      setError("Indiquez la référence de votre transaction.");
      return;
    }
    if (["usdt_trc20", "izichange_usdt"].includes(created.provider) && !isTronHash(externalRef)) {
      setError("Le hash d'une transaction TRON compte 64 caractères (chiffres et lettres a à f).");
      return;
    }
    setBusy("declare");
    try {
      const result = await markOrderPaid({ data: { orderId: created.id, externalRef: externalRef.trim() } });
      setExternalRef("");
      setCreated(null);
      await refreshAll();
      if (result?.status === "completed") toast.success("Transaction confirmée sur la blockchain : votre compte est crédité.");
      else if (["usdt_trc20", "izichange_usdt"].includes(created.provider)) {
        toast.message("Paiement déclaré : la transaction est vérifiée sur la blockchain, votre compte sera crédité dès sa confirmation.");
      } else toast.success("Paiement déclaré · validation du desk en cours");
    } catch (err) {
      setError(err?.message || "Déclaration impossible");
    } finally {
      setBusy(null);
    }
  };

  // Pre-fill the payout details with the ones used last time for this method (or the KYC name).
  useEffect(() => {
    const saved = limits.saved_payouts?.[withdrawProvider] ?? {};
    const prefill = { ...saved };
    for (const field of PAYOUT_METHODS[withdrawProvider]?.fields ?? []) {
      if (field.confirmOf && saved[field.confirmOf]) prefill[field.key] = saved[field.confirmOf];
      if (field.prefillName && !prefill[field.key] && limits.kyc_name) prefill[field.key] = limits.kyc_name;
    }
    setPayoutDetails(prefill);
  }, [withdrawProvider, limits.saved_payouts, limits.kyc_name]);

  const createWithdrawal = async () => {
    setError("");
    const value = Number(withdrawAmount);
    if (!value || value < limits.min_withdrawal) {
      setError(`Le retrait minimum est de ${limits.min_withdrawal} USD.`);
      return;
    }
    const check = validatePayout(withdrawProvider, payoutDetails);
    if (check.error) {
      setError(check.error);
      return;
    }
    if (value > bonusInfo.available) {
      setError(
        bonusInfo.locked
          ? `Montant retirable : $${formatMoney(bonusInfo.available)}. ${bonusInfo.remaining} lot(s) restent à négocier pour débloquer le bonus.`
          : "Solde disponible insuffisant pour ce retrait."
      );
      return;
    }
    setBusy("withdraw");
    try {
      await createWithdrawalOrder({ data: { amount: value, provider: withdrawProvider, details: payoutDetails } });
      await refreshAll();
      toast.success("Demande de retrait transmise au desk");
    } catch (err) {
      setError(err?.message || "Demande refusée");
    } finally {
      setBusy(null);
    }
  };

  const cancel = async (order) => {
    setBusy(order.id);
    try {
      await cancelMyOrder({ data: { orderId: order.id } });
      await refreshAll();
      toast.success("Demande annulée");
    } catch (err) {
      toast.error(err?.message || "Annulation impossible");
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Trésorerie"
        title="Dépôts & retraits"
        subtitle={`Dépôt minimum ${limits.min_deposit} USD · retrait minimum ${limits.min_withdrawal} USD · PayUnit, PayPal et USDT crédités automatiquement.`}
        actions={
          <Link
            to="/historique-transactions"
            className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted transition-colors hover:text-ui-strong"
          >
            Historique
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Solde disponible" value={`$${formatMoney(account?.balance ?? 0)}`} hint="Compte USD" />
        <StatCard label="Dépôts validés" value={`$${formatMoney(deposits)}`} tone="up" hint={`${transactions.filter((t) => t.type === "deposit").length} demande(s)`} />
        <StatCard label="Retraits validés" value={`$${formatMoney(withdrawals)}`} tone="down" hint={`${transactions.filter((t) => t.type === "withdrawal").length} demande(s)`} />
      </div>

      {!kycApproved && (
        <div className="mt-3 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3">
          <p className="text-[11.5px] font-semibold text-[#F59E0B]">
            {kycStarted ? "Vérification d'identité en cours" : "Vérification d'identité requise pour retirer"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-ui-body">
            {kycStarted
              ? "Vos dépôts et vos trades ne sont pas bloqués ; les retraits seront possibles dès la validation de votre dossier."
              : "Vous pouvez déposer et trader dès maintenant. Pour retirer, transmettez une pièce d'identité : cela protège votre compte contre la fraude."}{" "}
            <Link to="/verification-kyc" className="font-semibold text-[#F59E0B] underline">
              {kycStarted ? "Voir mon dossier" : "Vérifier mon identité"}
            </Link>
          </p>
        </div>
      )}

      {limits.welcome_bonus_enabled && (
        <div className="mt-3 border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-3">
          <p className="text-[11.5px] font-semibold text-[#10B981]">Bonus de bienvenue : {bonusLabel(limits)}</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-ui-body">
            Crédité automatiquement dès la confirmation du paiement éligible, puis retirable après {wageringLabel(limits)}.
          </p>
        </div>
      )}

      {bonusInfo.bonus > 0 && (
        <div className="mt-3 border border-[#C8A96A]/40 bg-[#C8A96A]/10 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11.5px] font-semibold text-[#C8A96A]">
              Bonus {bonusInfo.locked ? "verrouillé" : "débloqué"} : ${formatMoney(bonusInfo.bonus)}
            </p>
            <p className="tnum text-[10.5px] text-ui-body">
              {bonusInfo.traded} / {bonusInfo.required} lot(s)
            </p>
          </div>
          <div className="mt-2 h-1 w-full bg-ui-line">
            <div className="h-1 bg-[#C8A96A]" style={{ width: `${Math.round(bonusInfo.progress * 100)}%` }} />
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-ui-body">
            {bonusInfo.locked
              ? `Encore ${bonusInfo.remaining} lot(s) à négocier pour rendre ce bonus retirable. Montant retirable aujourd'hui : $${formatMoney(bonusInfo.available)}.`
              : "Volume atteint : le bonus fait partie de votre solde retirable."}
          </p>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Déposer des fonds" subtitle="Choisissez votre type de compte et votre moyen de paiement">
          <div className="space-y-3">
            {account?.account_type === "demo" && (
              <p className="border border-[#C8A96A]/30 bg-[#C8A96A]/5 px-3 py-2 text-[11px] leading-relaxed text-[#8A6A1F] dark:text-[#E5D3A8]">
                Vous êtes en compte démo : votre premier dépôt crédité bascule le compte en réel. Le solde et les
                positions démo sont alors remis à zéro.
              </p>
            )}
            <TierPicker
              value={tier}
              current={currentTier}
              onChange={(item) => {
                setTier(item.key);
                setAmount((value) => String(Math.max(Number(value) || 0, item.minDeposit)));
              }}
            />
            {!depositProviders.length && (
              <p className="border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2 text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                Aucun moyen de dépôt n'est disponible pour le moment. Contactez le support.
              </p>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {depositProviders.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setProvider(item.id)}
                  className={`border px-2.5 py-2 text-left ${
                    provider === item.id ? "border-[#10B981]/60 bg-[#10B981]/10" : "border-ui-line hover:border-ui-line2"
                  }`}
                >
                  <span className="block text-[11px] font-semibold text-ui-strong">{item.label}</span>
                  <span className="block text-[9px] uppercase tracking-[0.1em] text-ui-subtle">{item.tag}</span>
                </button>
              ))}
            </div>
            <TextField
              label={`Montant (USD) · minimum ${limits.min_deposit}`}
              type="number"
              min={limits.min_deposit}
              step="10"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <div className="grid grid-cols-4 gap-1">
              {QUICK.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String(value))}
                  className={`border py-1.5 text-[10.5px] font-semibold ${
                    Number(amount) === value
                      ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]"
                      : "border-ui-line text-ui-muted hover:text-ui-strong"
                  }`}
                >
                  ${formatMoney(value, 0)}
                </button>
              ))}
            </div>
            <ProtectionOptIn
              protection={limits.protection}
              firstDepositDone={limits.first_deposit_done ?? true}
              amount={amount}
              checked={protect}
              onChange={setProtect}
            />
            <PrimaryButton className="w-full" disabled={busy === "deposit" || !depositProviders.length} onClick={createDeposit}>
              {busy === "deposit" ? "Génération…" : ["payunit", "korapay", "zota", "cpay"].includes(provider) || (provider === "paypal_checkout" && limits.paypal_api) ? "Payer maintenant" : "Générer les instructions"}
            </PrimaryButton>
            <p className="text-[10px] leading-relaxed text-ui-subtle">
              {provider === "paypal_checkout" && limits.paypal_api
                ? "Le formulaire de carte sécurisé s'affiche sur cette page, sans redirection : votre compte est crédité automatiquement dès la confirmation."
                : ["payunit", "korapay", "zota", "cpay"].includes(provider)
                ? "Paiement sur la page sécurisée du prestataire : votre compte est crédité automatiquement dès la confirmation."
                : provider === "usdt_trc20"
                  ? "Après l'envoi, collez le hash de la transaction : il est vérifié sur la blockchain et votre compte est crédité automatiquement."
                  : "Montant crédité en USD sur votre compte réel dès vérification de la réception par le desk."}
            </p>
          </div>
        </Panel>

        <Panel title="Retirer des fonds" subtitle={`Minimum ${limits.min_withdrawal} USD · KYC validé requis`}>
          <div className="space-y-3">
            <TextField
              label={`Montant (USD) · minimum ${limits.min_withdrawal}`}
              type="number"
              min={limits.min_withdrawal}
              step="10"
              value={withdrawAmount}
              onChange={(event) => setWithdrawAmount(event.target.value)}
            />
            <SelectField label="Moyen de retrait" value={withdrawProvider} onChange={(event) => setWithdrawProvider(event.target.value)}>
              {withdrawalProviders.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.tag}
                </option>
              ))}
            </SelectField>
            <PayoutDetailsForm
              method={withdrawProvider}
              values={payoutDetails}
              onChange={setPayoutDetails}
              kycName={limits.kyc_name}
            />
            <GhostButton className="w-full" disabled={busy === "withdraw" || !kycApproved} onClick={createWithdrawal}>
              {busy === "withdraw" ? "Envoi…" : "Demander le retrait"}
            </GhostButton>
            <p className="text-[10px] leading-relaxed text-ui-subtle">
              {kycApproved
                ? `Retirable : $${formatMoney(bonusInfo.available)}${
                    bonusInfo.locked ? ` · bonus verrouillé : $${formatMoney(bonusInfo.bonus)}` : ""
                  } · le montant est bloqué jusqu'au traitement.`
                : "Votre vérification d'identité doit être validée avant tout retrait."}
            </p>
          </div>
        </Panel>
      </div>

      {error && <p className="mt-2 text-[11px] text-[#EF4444]">{error}</p>}

      {created && (
        <div className="mt-3 border border-ui-line bg-ui-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-line px-4 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
              Instructions · {providerLabel(created.provider)}
            </p>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(created.reference);
                toast.success("Référence copiée");
              }}
              className="flex items-center gap-1 text-[10px] font-semibold text-[#10B981]"
            >
              {created.reference} <Copy className="h-3 w-3" />
            </button>
          </div>
          <pre className="whitespace-pre-wrap px-4 py-3 font-body text-[10.5px] leading-relaxed text-ui-muted">
            {String(created.instructions ?? "").split("\n").map((line, index) => (
              <span key={index} className="block">{line}</span>
            ))}
          </pre>
          {created.paypal_card && created.status === "pending" && (
            <PaypalCardForm
              order={created}
              onPaid={async () => {
                setCreated(null);
                toast.success("Paiement confirmé : votre compte est crédité.");
                await refreshAll();
              }}
            />
          )}
          {created.provider === "paypal_checkout" && !created.paypal_card && limits.paypal_checkout_link && (
            <div className="border-t border-ui-line px-4 py-3">
              <a
                href={limits.paypal_checkout_link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 bg-[#C1121F] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90"
              >
                Payer par carte <ExternalLink className="h-3 w-3" />
              </a>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ui-subtle">
                Paiement sécurisé par PayPal Checkout. Déclarez ensuite la référence PayPal pour validation du desk.
              </p>
            </div>
          )}
          <div className={`flex flex-wrap items-end gap-2 border-t border-ui-line px-4 py-3 ${created.paypal_card ? "hidden" : ""}`}>
            <div className="min-w-[220px] flex-1">
              <TextField
                label={declarationCopy(created.provider).label}
                value={externalRef}
                onChange={(event) => setExternalRef(stripInvisible(event.target.value, { compact: declarationCopy(created.provider).compact }))}
                onPaste={replaceOnPaste(setExternalRef, { compact: declarationCopy(created.provider).compact, valid: isTronHash })}
                placeholder={declarationCopy(created.provider).placeholder}
              />
              <p className="mt-1 text-[10px] leading-relaxed text-ui-subtle">{declarationCopy(created.provider).help}</p>
            </div>
            <PrimaryButton disabled={busy === "declare"} onClick={declarePaid}>
              {busy === "declare" ? "Envoi…" : "J'ai effectué le paiement"}
            </PrimaryButton>
            <GhostButton onClick={() => setCreated(null)}>Fermer</GhostButton>
          </div>
        </div>
      )}

      <div className="mt-3">
        <Panel title="Mes demandes" subtitle="Suivi des dépôts et retraits" bodyClassName="">
          {orders.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-ui-subtle">Aucune demande pour le moment.</p>
          ) : (
            orders.map((order) => {
              const status = clientStatus(order);
              return (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-line/70 px-4 py-2.5 last:border-0">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-ui-strong">
                      <span className={order.type === "deposit" ? "text-[#10B981]" : "text-[#EF4444]"}>
                        {order.type === "deposit" ? "Dépôt" : "Retrait"}
                      </span>{" "}
                      <span className="tnum">${formatMoney(order.credited_amount ?? order.amount)}</span>
                      <span className="ml-2 font-normal text-ui-subtle">{providerLabel(order.provider)}</span>
                    </p>
                    <p className="truncate text-[9.5px] text-ui-subtle">
                      {order.reference} · {formatDateTime(order.created_date)}
                    </p>
                    {order.admin_note && <p className="text-[9.5px] text-[#F59E0B]">Motif : {order.admin_note}</p>}
                    {order.payout_ref && <p className="truncate text-[9.5px] text-ui-subtle">Réf. d'envoi : {order.payout_ref}</p>}
                    <OrderProgress order={order} />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {order.status === "pending" && order.checkout_url && (
                      <a
                        href={order.checkout_url}
                        className="border border-[#10B981]/50 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#10B981] hover:bg-[#10B981]/10"
                      >
                        Payer
                      </a>
                    )}
                    {order.status === "pending" && (
                      <DangerButton className="px-2 py-1" disabled={busy === order.id} onClick={() => cancel(order)}>
                        Annuler
                      </DangerButton>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </Panel>
      </div>
    </AppShell>
  );
}