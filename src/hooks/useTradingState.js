import { useCallback, useEffect, useRef, useState } from "react";
import { getTradingState } from "@/lib/server-fns";
import { triggerPendingOrder } from "@/lib/orders-fns";

export function useTradingState() {
  const [state, setState] = useState({
    account: null,
    open: [],
    closed: [],
    pending: [],
    transactions: [],
    loading: true,
    error: null,
  });

  const reload = useCallback(async () => {
    try {
      const data = await getTradingState();
      setState({
        account: data.account,
        open: data.open,
        closed: data.closed,
        pending: data.pending ?? [],
        transactions: data.transactions ?? [],
        loading: false,
        error: null,
      });
      return data;
    } catch (error) {
      setState((prev) => ({ ...prev, loading: false, error }));
      throw error;
    }
  }, []);

  useEffect(() => {
    reload().catch(() => {});
  }, [reload]);

  return { ...state, reload };
}

export function useRiskEngine(positions, prices, onHit) {
  useEffect(() => {
    positions.forEach((position) => {
      const price = prices[position.symbol];
      if (!price) return;
      const isLong = position.side === "buy";
      const hitStop = position.stop_loss
        ? isLong
          ? price <= position.stop_loss
          : price >= position.stop_loss
        : false;
      const hitTarget = position.take_profit
        ? isLong
          ? price >= position.take_profit
          : price <= position.take_profit
        : false;
      if (hitStop) onHit(position, "stop_loss", price);
      else if (hitTarget) onHit(position, "take_profit", price);
    });
  }, [positions, prices, onHit]);
}

// Watches pending orders against live prices and executes them when reached.
export function usePendingOrders(orders, prices, onTriggered) {
  const busy = useRef(new Set());

  useEffect(() => {
    (orders ?? []).forEach((order) => {
      if (order.status !== "pending" || busy.current.has(order.id)) return;
      const price = prices[order.symbol];
      if (!price) return;

      const isLimit = order.order_type === "limit";
      const reached = isLimit
        ? order.side === "buy"
          ? price <= order.trigger_price
          : price >= order.trigger_price
        : order.side === "buy"
          ? price >= order.trigger_price
          : price <= order.trigger_price;

      if (!reached) return;

      busy.current.add(order.id);
      triggerPendingOrder({ data: { orderId: order.id, price: order.trigger_price } })
        .then((result) => {
          if (!result?.skipped) onTriggered?.(order);
          // Skipped (market closed, already executed): let the server engine retry instead of every tick.
          setTimeout(() => busy.current.delete(order.id), result?.skipped ? 30_000 : 0);
        })
        .catch(() => setTimeout(() => busy.current.delete(order.id), 30_000));
    });
  }, [orders, prices, onTriggered]);
}