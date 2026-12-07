import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import OrderProgress, { clientStatus } from "@/components/funds/OrderProgress";
import { createFileRoute, Link } from "@tanstack/react-router";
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
import { MIN_DEPOSIT, MIN_WITHDRAWAL, PROVIDERS, WITHDRAWAL_PROVIDERS, providerLabel } from "@/lib/psp";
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

const QUICK = [100, 500, 1000, 5000];


function FundsPage() {
  const { account, transactions, reload: reloadTrading } = useTradingState();
  const { state: onboarding, reload: reloadOnboarding } = useOnboarding();
  const [orders, setOrders] = useState([]);
  const [provider, setProvider] = useState(PROVIDERS[0].id);
  const [withdrawProvider, setWithdrawProvider] = useState("usdt_trc20");
  const [amount, setAmount] = useState("500");
  const [created, setCreated] = useState(null);
  const [externalRef, setExternalRef] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("100");
  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [limits, setLimits] = useState({
    min_deposit: MIN_DEPOSIT,
    min_withdrawal: MIN_WITHDRAWAL,
    welcome_bonus_enabled: false,
    welcome_bonus_percent: 0,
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
  const depositProviders = PROVIDERS.filter((item) => !disabled.includes(item.id));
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
    const orderId = new URLSearchParams(window.location.search).get("payunit");
    if (!orderId) return;
    window.history.replaceState(null, "", window.location.pathname);
    checkMyPayunitOrder({ data: { orderId } })
      .then((result) => {
        if (result.status === "completed") toast.success("Paiement confirmé : votre compte est crédité.");
        else if (result.status === "cancelled") toast.error("Le paiement PayUnit a échoué ou a été annulé.");
        else toast.message("Paiement en cours de confirmation par PayUnit. Votre compte sera crédité automatiquement.");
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
      const order = await createDepositOrder({ data: { amount: value, provider } });
      if (order.checkout_url) {
        toast.success("Redirection vers la page de paiement sécurisée PayUnit…");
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
    setBusy("declare");
    try {
      await markOrderPaid({ data: { orderId: created.id, externalRef: externalRef.trim() } });
      setExternalRef("");
      setCreated(null);
      await refreshAll();
      toast.success("Paiement déclaré · validation du desk en cours");
    } catch (err) {
      setError(err?.message || "Déclaration impossible");
    } finally {
      setBusy(null);
    }
  };

  const createWithdrawal = async () => {
    setError("");
    const value = Number(withdrawAmount);
    if (!value || value < limits.min_withdrawal) {
      setError(`Le retrait minimum est de ${limits.min_withdrawal} USD.`);
      return;
    }
    if (destination.trim().length < 4) {
      setError("Indiquez la destination du retrait (adresse ou compte).");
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
      await createWithdrawalOrder({ data: { amount: value, provider: withdrawProvider, destination: destination.trim() } });
      setDestination("");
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
        subtitle={`Dépôt minimum ${limits.min_deposit} USD · retrait minimum ${limits.min_withdrawal} USD · chaque opération est validée par le desk.`}
        actions={
          <Link
            to="/historique-transactions"
            className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] transition-colors hover:text-[#F9FAFB]"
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

      {!kycStarted && (
        <div className="mt-3 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3">
          <p className="text-[11.5px] font-semibold text-[#F59E0B]">Vérification d'identité requise</p>
          <p className="mt-0.5 text-[10.5px] text-[#D1D5DB]">
            Un dépôt nécessite un dossier KYC soumis.{" "}
            <Link to="/onboarding" className="font-semibold text-[#F59E0B] underline">
              Compléter mon dossier
            </Link>
          </p>
        </div>
      )}

      {limits.welcome_bonus_enabled && (
        <div className="mt-3 border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-3">
          <p className="text-[11.5px] font-semibold text-[#10B981]">Bonus : {bonusLabel(limits)}</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#D1D5DB]">
            Crédité automatiquement par le desk à la validation du dépôt éligible, puis retirable après{" "}
            {wageringLabel(limits)}.
          </p>
        </div>
      )}

      {bonusInfo.bonus > 0 && (
        <div className="mt-3 border border-[#C8A96A]/40 bg-[#C8A96A]/10 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11.5px] font-semibold text-[#C8A96A]">
              Bonus {bonusInfo.locked ? "verrouillé" : "débloqué"} : ${formatMoney(bonusInfo.bonus)}
            </p>
            <p className="tnum text-[10.5px] text-[#D1D5DB]">
              {bonusInfo.traded} / {bonusInfo.required} lot(s)
            </p>
          </div>
          <div className="mt-2 h-1 w-full bg-[#1F2937]">
            <div className="h-1 bg-[#C8A96A]" style={{ width: `${Math.round(bonusInfo.progress * 100)}%` }} />
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#D1D5DB]">
            {bonusInfo.locked
              ? `Encore ${bonusInfo.remaining} lot(s) à négocier pour rendre ce bonus retirable. Montant retirable aujourd'hui : $${formatMoney(bonusInfo.available)}.`
              : "Volume atteint : le bonus fait partie de votre solde retirable."}
          </p>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Déposer des fonds" subtitle="Carte bancaire, USDT, PayUnit, PayPal ou virement">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {depositProviders.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setProvider(item.id)}
                  className={`border px-2.5 py-2 text-left ${
                    provider === item.id ? "border-[#10B981]/60 bg-[#10B981]/10" : "border-[#1F2937] hover:border-[#374151]"
                  }`}
                >
                  <span className="block text-[11px] font-semibold text-[#F9FAFB]">{item.label}</span>
                  <span className="block text-[9px] uppercase tracking-[0.1em] text-[#6B7280]">{item.tag}</span>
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
                      : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                  }`}
                >
                  ${formatMoney(value, 0)}
                </button>
              ))}
            </div>
            <PrimaryButton className="w-full" disabled={busy === "deposit" || !kycStarted} onClick={createDeposit}>
              {busy === "deposit" ? "Génération…" : "Générer les instructions"}
            </PrimaryButton>
            <p className="text-[10px] leading-relaxed text-[#6B7280]">
              Montant converti et crédité en USD sur votre compte réel dès validation par le desk conformité.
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
            <TextField
              label="Destination"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Adresse USDT / IBAN / e-mail PayPal"
            />
            <GhostButton className="w-full" disabled={busy === "withdraw" || !kycApproved} onClick={createWithdrawal}>
              {busy === "withdraw" ? "Envoi…" : "Demander le retrait"}
            </GhostButton>
            <p className="text-[10px] leading-relaxed text-[#6B7280]">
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
        <div className="mt-3 border border-[#1F2937] bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] px-4 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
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
          <pre className="whitespace-pre-wrap px-4 py-3 font-body text-[10.5px] leading-relaxed text-[#9CA3AF]">
            {created.instructions}
          </pre>
          {created.provider === "paypal_checkout" && limits.paypal_checkout_link && (
            <div className="border-t border-[#1F2937] px-4 py-3">
              <a
                href={limits.paypal_checkout_link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 bg-[#C1121F] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90"
              >
                Payer par carte <ExternalLink className="h-3 w-3" />
              </a>
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#6B7280]">
                Paiement sécurisé par PayPal Checkout. Déclarez ensuite la référence PayPal pour validation du desk.
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2 border-t border-[#1F2937] px-4 py-3">
            <div className="min-w-[220px] flex-1">
              <TextField
                label="Référence de la transaction"
                value={externalRef}
                onChange={(event) => setExternalRef(event.target.value)}
                placeholder="Hash USDT, ID PayUnit, ID PayPal…"
              />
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
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucune demande pour le moment.</p>
          ) : (
            orders.map((order) => {
              const status = clientStatus(order);
              return (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-[#F9FAFB]">
                      <span className={order.type === "deposit" ? "text-[#10B981]" : "text-[#EF4444]"}>
                        {order.type === "deposit" ? "Dépôt" : "Retrait"}
                      </span>{" "}
                      <span className="tnum">${formatMoney(order.credited_amount ?? order.amount)}</span>
                      <span className="ml-2 font-normal text-[#6B7280]">{providerLabel(order.provider)}</span>
                    </p>
                    <p className="truncate text-[9.5px] text-[#6B7280]">
                      {order.reference} · {formatDateTime(order.created_date)}
                    </p>
                    {order.admin_note && <p className="text-[9.5px] text-[#F59E0B]">Motif : {order.admin_note}</p>}
                    {order.payout_ref && <p className="truncate text-[9.5px] text-[#6B7280]">Réf. d'envoi : {order.payout_ref}</p>}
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