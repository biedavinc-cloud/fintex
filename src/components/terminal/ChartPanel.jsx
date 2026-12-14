import ProChart from "@/components/terminal/ProChart";

// The trading chart: Fintex's own advanced chart (history over years, drawing tools, indicators), whose
// last candle follows the execution quote shown in the order ticket. Open positions, their SL / TP, pending
// orders and the closed trades of the instrument are drawn on it.
export default function ChartPanel({ instrument, height = "clamp(360px, 62vh, 720px)", positions, pendingOrders, closedTrades, tier }) {
  return <ProChart instrument={instrument} height={height} positions={positions} pendingOrders={pendingOrders} closedTrades={closedTrades} tier={tier} />;
}
