import { t } from "@/i18n/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { INSTRUMENTS, formatMoney, formatPrice, getInstrument, positionPnl, requiredMargin } from "@/lib/instruments";
import { bidAsk } from "@/lib/pricing";
import { useLivePrices, useMarketQuotes } from "@/hooks/useLivePrices";
import { useOnboarding } from "@/hooks/useOnboarding";
import { usePendingOrders, useRiskEngine, useTradingState } from "@/hooks/useTradingState";
import { closePosition, openPosition } from "@/lib/server-fns";
import { cancelPendingOrder, createPendingOrder } from "@/lib/orders-fns";
import AppShell from "@/components/app/AppShell";
import { useQuery } from "@tanstack/react-query";
import { getTradingAccounts } from "@/lib/account-fns";
import PageHeader from "@/components/app/PageHeader";
import { Badge } from "@/components/app/ui";
import AccountBar from "@/components/terminal/AccountBar";
import MarketWatch from "@/components/terminal/MarketWatch";
import ChartPanel from "@/components/terminal/ChartPanel";
import OrderTicket from "@/components/terminal/OrderTicket";
import PendingOrdersPanel from "@/components/terminal/PendingOrdersPanel";
import PositionsTable from "@/components/terminal/PositionsTable";
import ClosedTradesPanel from "@/components/terminal/ClosedTradesPanel";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";

export const Route = createFileRoute("/_authed/terminal")({
  validateSearch: (search) => ({
    symbol: typeof search.symbol === "string" ? search.symbol : undefined,
  }),
  head: () => ({ meta: [{ title: t("Terminal · Fintex Capital") }] }),
  component: TerminalPage,
});

const ALL_SYMBOLS = INSTRUMENTS.map((inst) => inst.symbol);

function TerminalPage() {
  const { symbol: requested } = Route.useSearch();
  const [symbol, setSymbol] = useState(requested && getInstrument(requested) ? requested : "XAU/USD");
  const prices = useLivePrices(ALL_SYMBOLS);
  const openMarketPrices = useLivePrices(ALL_SYMBOLS, { liveOnly: true });
  const { feed } = useMarketQuotes();
  const { account, open, pending, closed, loading, reload } = useTradingState();
  const { state: onboarding } = useOnboarding();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [side, setSide] = useState("buy");
  const [sheetOpen, setSheetOpen] = useState(false);
  const engineBusy = useRef(new Set());

  const instrument = getInstrument(symbol) ?? INSTRUMENTS[0];
  const price = prices[symbol];
  const mobileQuote = price ? bidAsk(symbol, price, String(account?.tier ?? "prime").toLowerCase()) : null;
  const tierKey = (account?.tier ?? "Prime").toLowerCase();
  // Floating P&L at the price a close would get (bid for a buy, ask for a sell), like the server.
  const exitOf = (position) => {
    const mid = prices[position.symbol];
    if (!mid) return position.entry_price;
    const q = bidAsk(position.symbol, mid, tierKey);
    return position.side === "buy" ? q.bid : q.ask;
  };
  const floating = open.reduce((sum, position) => sum + positionPnl(position, exitOf(position)), 0);
  const usedMargin = open.reduce(
    (sum, position) => sum + requiredMargin(position.symbol, position.lots, prices[position.symbol] ?? position.entry_price),
    0
  );
  const balance = account?.balance ?? 0;
  const equity = balance + floating;
  const freeMargin = equity - usedMargin;

  const handleOpen = async (nextSide, lots, meta = {}) => {
    setBusy(true);
    try {
      const quote = bidAsk(symbol, price, tierKey);
      const fill = nextSide === "buy" ? quote.ask : quote.bid;

      if (meta.orderType && meta.orderType !== "market") {
        await createPendingOrder({
          data: {
            symbol,
            side: nextSide,
            order_type: meta.orderType,
            lots,
            trigger_price: meta.triggerPrice ?? fill,
            stop_loss: meta.stopLoss,
            take_profit: meta.takeProfit,
          },
        });
        toast.success(`Ordre ${meta.orderType === "limit" ? "limite" : "stop"} placé sur ${symbol}`);
      } else {
        // The price shown when the button was pressed travels with the order: the server refuses the fill if
        // the market moved against the client beyond the tolerance chosen (requote).
        const position = await openPosition({
          data: {
            symbol,
            side: nextSide,
            lots,
            expected_price: fill,
            ...(meta.deviation != null ? { deviation: meta.deviation } : {}),
            stop_loss: meta.stopLoss,
            take_profit: meta.takeProfit,
          },
        });
        const slip = Number(position?.slippage_pips ?? 0);
        toast.success(
          `${nextSide === "buy" ? "Achat" : "Vente"} de ${lots} lot(s) ${symbol} exécuté à ${formatPrice(position?.entry_price, instrument.digits)}${
            slip ? ` · ${slip > 0 ? `${t("glissement")} ${slip}` : `${t("amélioration")} ${Math.abs(slip)}`} pip(s)` : ""
          }`
        );
      }

      setSheetOpen(false);
      reload().catch(() => {});
    } catch (error) {
      toast.error(error?.message || "Ordre rejeté");
    } finally {
      setBusy(false);
    }
  };

  const handleClose = useCallback(
    async (position, reason = "manual") => {
      setBusyId(position.id);
      try {
        const quote = bidAsk(position.symbol, prices[position.symbol] ?? position.entry_price, tierKey);
        const exit = position.side === "buy" ? quote.bid : quote.ask;
        const result = await closePosition({ data: { positionId: position.id, price: exit, reason } });
        await reload();
        toast.success(
          `${reason === "stop_loss" ? "Stop-loss déclenché" : reason === "take_profit" ? "Take-profit atteint" : "Position clôturée"} · ${
            result.pnl >= 0 ? "+" : "−"
          }$${formatMoney(Math.abs(result.pnl))}`
        );
      } catch (error) {
        toast.error(error?.message || "Clôture impossible");
      } finally {
        setBusyId(null);
      }
    },
    [prices, reload, tierKey]
  );

  const handleCancelPending = async (order) => {
    setBusyId(order.id);
    try {
      await cancelPendingOrder({ data: { orderId: order.id } });
      await reload();
      toast.success("Ordre en attente annulé");
    } catch (error) {
      toast.error(error?.message || "Annulation impossible");
    } finally {
      setBusyId(null);
    }
  };

  const onTriggered = useCallback(
    (order) => {
      toast.success(`Ordre ${order.order_type} déclenché sur ${order.symbol}`);
      reload().catch(() => {});
    },
    [reload]
  );

  usePendingOrders(pending, openMarketPrices, onTriggered);

  const riskHit = useCallback(
    (position, reason, exitPrice) => {
      if (engineBusy.current.has(position.id)) return;
      engineBusy.current.add(position.id);
      closePosition({ data: { positionId: position.id, price: exitPrice, reason } })
        .then(() => {
          toast.warning(
            `${reason === "stop_loss" ? "Stop-loss" : "Take-profit"} atteint sur ${position.symbol} · position clôturée`
          );
          engineBusy.current.delete(position.id);
          return reload();
        })
        // Market closed or already settled by the server engine: retry later, not on every tick.
        .catch(() => setTimeout(() => engineBusy.current.delete(position.id), 30_000));
    },
    [reload]
  );

  useRiskEngine(open, openMarketPrices, riskHit);

  useEffect(() => {
    if (requested && getInstrument(requested)) setSymbol(requested);
  }, [requested]);

  // Until the multi-asset feed is configured only crypto is quoted: open on Bitcoin rather than an empty chart.
  useEffect(() => {
    if (!requested && feed && !feed.multiAsset) setSymbol((current) => (current === "XAU/USD" ? "BTC/USD" : current));
  }, [feed, requested]);

  const { data: accounts } = useQuery({ queryKey: ["trading-accounts"], queryFn: () => getTradingAccounts(), staleTime: 15_000 });
  const demoMode = accounts?.active === "demo";
  useEffect(() => {
    // The file must be complete to trade real money (the deposit itself is checked when an order is placed);
    // the demo account is open to every registered client.
    if (!accounts || demoMode) return;
    if (onboarding && ["profile", "kyc", "questionnaire"].includes(onboarding.nextStep)) {
      navigate({ to: "/onboarding", replace: true });
    }
  }, [onboarding, navigate, accounts, demoMode]);

  const selectSymbol = (next) => {
    setSymbol(next);
    setSheetOpen(false);
  };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Exécution"
        title="Terminal de trading"
        subtitle="Prix bid/ask réels, ordres au marché, limites et stops, marge calculée par instrument, SL/TP exécutés automatiquement."
        actions={
          <>
            {account?.account_type === "demo" && <Badge tone="warn">Compte démo</Badge>}
            <Link
              to="/historique-positions"
              className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted transition-colors hover:text-ui-strong"
            >
              Ordres &amp; positions
            </Link>
            <Link
              to="/gestion-risques"
              className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted transition-colors hover:text-ui-strong"
            >
              Risques
            </Link>
          </>
        }
      />

      {demoMode && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2.5">
          <p className="text-[11.5px] text-ui-strong">
            Compte démo : vous tradez avec un solde virtuel, aux prix réels du marché. Aucun gain ni perte réel.
          </p>
          <Link to="/gestion-fonds" className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#F59E0B]">
            Passer au réel
          </Link>
        </div>
      )}

      {!demoMode && onboarding && onboarding.funded && !onboarding.credited && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#F59E0B]/30 bg-[#F59E0B]/5 px-4 py-2.5">
          <p className="text-[11.5px] text-ui-strong">
            {onboarding.funded
              ? "Votre dépôt est en cours de validation : vous pourrez trader dès qu'il sera crédité."
              : "Déposez des fonds pour commencer à trader. Les cotations et le graphique restent accessibles."}
          </p>
          <Link to="/gestion-fonds" className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#F59E0B]">
            Déposer des fonds
          </Link>
        </div>
      )}

      {usedMargin > 0 && (equity / usedMargin) * 100 < 100 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#EF4444]/50 bg-[#EF4444]/10 px-4 py-2.5">
          <p className="text-[11.5px] font-semibold text-ui-strong">
            {`Appel de marge : niveau ${Math.round((equity / usedMargin) * 100)} %. À 50 %, vos positions les plus perdantes sont clôturées automatiquement.`}
          </p>
          <Link to="/gestion-fonds" className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#EF4444]">
            Déposer des fonds
          </Link>
        </div>
      )}

      <AccountBar
        equity={equity}
        balance={balance}
        freeMargin={freeMargin}
        marginLevel={usedMargin > 0 ? (equity / usedMargin) * 100 : 0}
        floating={floating}
        loading={loading}
      />

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:hidden">
        {INSTRUMENTS.slice(0, 8).map((inst) => (
          <button
            key={inst.symbol}
            type="button"
            onClick={() => selectSymbol(inst.symbol)}
            className={`shrink-0 border px-3 py-1.5 text-[11px] font-semibold ${
              inst.symbol === symbol
                ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                : "border-ui-line text-ui-muted"
            }`}
          >
            {inst.symbol}
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[200px_minmax(0,1fr)_296px] 2xl:grid-cols-[240px_minmax(0,1fr)_320px]">
        <div className="hidden lg:block">
          <MarketWatch prices={prices} active={symbol} onSelect={selectSymbol} />
        </div>

        <div className="min-w-0 space-y-3">
          <ChartPanel
            instrument={instrument}
            height="clamp(380px, 64vh, 760px)"
            positions={open.filter((position) => position.symbol === symbol)}
            pendingOrders={pending.filter((order) => order.symbol === symbol && order.status === "pending")}
            closedTrades={closed.filter((trade) => trade.symbol === symbol).slice(0, 20)}
            tier={tierKey}
          />
          <div className="hidden lg:block">
            <PositionsTable positions={open} prices={prices} tier={tierKey} onClose={handleClose} busyId={busyId} loading={loading} onSelect={setSymbol} />
          </div>
          <div className="hidden lg:block">
            <PendingOrdersPanel orders={pending} prices={prices} onCancel={handleCancelPending} busyId={busyId} />
          </div>
          <div className="hidden lg:block">
            <ClosedTradesPanel trades={closed} current={symbol} onSelect={setSymbol} />
          </div>
        </div>

        <div className="hidden lg:block">
          <OrderTicket
            instrument={instrument}
            price={price}
            side={side}
            onSideChange={setSide}
            onSubmit={handleOpen}
            busy={busy}
            freeMargin={freeMargin}
            tier={tierKey}
            swapFree={Boolean(account?.swap_free)}
          />
        </div>
      </div>

      <div className="mt-3 space-y-3 lg:hidden">
        <PositionsTable positions={open} prices={prices} tier={tierKey} onClose={handleClose} busyId={busyId} loading={loading} onSelect={setSymbol} />
        <PendingOrdersPanel orders={pending} prices={prices} onCancel={handleCancelPending} busyId={busyId} />
        <ClosedTradesPanel trades={closed} current={symbol} onSelect={setSymbol} />
      </div>

      <div
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-px border-t border-ui-line bg-ui-line pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{ backgroundColor: "rgb(var(--ui-line))" }}
      >
        <button
          type="button"
          onClick={() => {
            setSide("buy");
            setSheetOpen(true);
          }}
          className="bg-[#10B981] py-3.5 text-[12px] font-bold uppercase tracking-[0.16em] text-[#06241A]"
        >
          Acheter · {mobileQuote ? formatPrice(mobileQuote.ask, instrument.digits) : "—"}
        </button>
        <button
          type="button"
          onClick={() => {
            setSide("sell");
            setSheetOpen(true);
          }}
          className="bg-[#EF4444] py-3.5 text-[12px] font-bold uppercase tracking-[0.16em] text-[#2A0808]"
        >
          Vendre · {mobileQuote ? formatPrice(mobileQuote.bid, instrument.digits) : "—"}
        </button>
      </div>
      <div className="h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden" />

      <Drawer open={sheetOpen} onOpenChange={setSheetOpen}>
        <DrawerContent className="max-h-[88vh] border-ui-line bg-ui-bg text-ui-strong">
          <DrawerHeader className="text-left">
            <DrawerTitle className="text-[13px] font-semibold text-ui-strong">{symbol} · nouveau ticket</DrawerTitle>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-6">
            <OrderTicket
              instrument={instrument}
              price={price}
              side={side}
              onSideChange={setSide}
              onSubmit={handleOpen}
              busy={busy}
              freeMargin={freeMargin}
              tier={tierKey}
              swapFree={Boolean(account?.swap_free)}
            />
          </div>
        </DrawerContent>
      </Drawer>
    </AppShell>
  );
}