import ProChart from "@/components/terminal/ProChart";

// The trading chart: Fintex's own advanced chart (history over years, drawing tools, indicators), whose
// last candle follows the execution quote shown in the order ticket.
export default function ChartPanel({ instrument, height = "clamp(360px, 62vh, 720px)" }) {
  return <ProChart instrument={instrument} height={height} />;
}
