import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { adminOverview } from "@/lib/admin-fns";
import { formatMoney } from "@/lib/instruments";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/")({
  head: () => ({ meta: [{ title: t("Vue d'ensemble · Back-office Fintex") }] }),
  component: AdminOverview,
});

function Tile({ label, value, hint, tone }) {
  return (
    <div className="border border-[#1F2937] bg-[#111827] px-3.5 py-3">
      <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">{label}</p>
      <p className={`tnum mt-1 text-[19px] font-semibold ${tone ?? "text-[#F9FAFB]"}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[9.5px] text-[#4B5563]">{hint}</p>}
    </div>
  );
}

function AdminOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await adminOverview());
      setError("");
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <div className="grid place-items-center py-20">
        {error ? <p className="text-[11.5px] text-[#EF4444]">{error}</p> : <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />}
      </div>
    );
  }

  const { counts, kycQueue, paymentQueue, flows, exposure } = data;
  const money = (value) => `${value < 0 ? "−" : ""}$${formatMoney(Math.abs(value))}`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Conformité & opérations</p>
          <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Vue d'ensemble</h1>
        </div>
        <p className="text-[10px] text-[#6B7280]">Données consolidées en temps réel</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Tile label="Clients" value={counts.clients} hint={`${counts.fundedClients} financés · +${counts.newClients7d} en 7 j · ${counts.demoAccounts} démo`} />
        <Tile label="KYC en attente" value={counts.kycPending} hint={`${counts.kycApproved} validés`} tone="text-[#F59E0B]" />
        <Tile label="Dépôts à valider" value={counts.depositsAwaiting} hint={`${counts.withdrawalsPending} retraits en cours`} tone="text-[#60A5FA]" />
        <Tile label="Fonds clients (réels)" value={`$${formatMoney(counts.aum)}`} hint={`${counts.openPositions} positions ouvertes`} />
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Tile label="Dépôts 30 j" value={money(flows.deposits30d)} tone="text-[#10B981]" />
        <Tile label="Retraits 30 j" value={money(flows.withdrawals30d)} tone="text-[#EF4444]" />
        <Tile label="Net 30 j" value={money(flows.deposits30d - flows.withdrawals30d)} />
        <Tile label="Revenus facturés 30 j" value={money(flows.revenue30d + flows.swaps30d)} hint="Commissions, swaps, frais bots, primes · hors spread" tone="text-[#C8A96A]" />
        <Tile label="Résultat clients 30 j" value={money(flows.clientPnl30d)} hint={`Remboursements protection ${money(flows.refunds30d)}`} />
      </div>

      <section className="mt-3 border border-[#1F2937] bg-[#111827]">
        <div className="flex items-center justify-between border-b border-[#1F2937] px-4 py-2.5">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Exposition nette du desk (comptes réels)</p>
          <Link to="/admin/trades" className="flex items-center gap-1 text-[10px] font-semibold text-[#C8A96A]">
            Positions <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
        {exposure.length === 0 ? (
          <p className="px-4 py-5 text-center text-[11px] text-[#6B7280]">Aucune position ouverte sur un compte réel.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[11px]">
              <thead>
                <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">
                  <th className="px-4 py-2">Instrument</th>
                  <th className="px-2 py-2 text-right">Achat (lots)</th>
                  <th className="px-2 py-2 text-right">Vente (lots)</th>
                  <th className="px-2 py-2 text-right">Net</th>
                  <th className="px-2 py-2 text-right">Positions</th>
                  <th className="px-4 py-2 text-right">P&L clients latent</th>
                </tr>
              </thead>
              <tbody>
                {exposure.map((row) => (
                  <tr key={row.symbol} className="border-t border-[#1F2937]/70">
                    <td className="px-4 py-1.5 font-semibold text-[#F9FAFB]">{row.symbol}</td>
                    <td className="tnum px-2 py-1.5 text-right text-[#10B981]">{row.long}</td>
                    <td className="tnum px-2 py-1.5 text-right text-[#EF4444]">{row.short}</td>
                    <td className="tnum px-2 py-1.5 text-right text-[#F9FAFB]">{row.net > 0 ? `+${row.net}` : row.net}</td>
                    <td className="tnum px-2 py-1.5 text-right text-[#9CA3AF]">{row.count}</td>
                    <td className={`tnum px-4 py-1.5 text-right ${row.pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>{money(row.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <section className="border border-[#1F2937] bg-[#111827]">
          <div className="flex items-center justify-between border-b border-[#1F2937] px-4 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">File de vérification KYC</p>
            <Link to="/admin/kyc" className="flex items-center gap-1 text-[10px] font-semibold text-[#C8A96A]">
              Tout voir <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          {kycQueue.length === 0 ? (
            <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucun document en attente.</p>
          ) : (
            kycQueue.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-semibold text-[#F9FAFB]">{doc.client_name}</p>
                  <p className="truncate text-[9.5px] text-[#6B7280]">{doc.doc_type} · {doc.client_email}</p>
                </div>
                <Badge tone="warn">À vérifier</Badge>
              </div>
            ))
          )}
        </section>

        <section className="border border-[#1F2937] bg-[#111827]">
          <div className="flex items-center justify-between border-b border-[#1F2937] px-4 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Opérations à valider</p>
            <Link to="/admin/paiements" className="flex items-center gap-1 text-[10px] font-semibold text-[#C8A96A]">
              Tout voir <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          {paymentQueue.length === 0 ? (
            <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucune opération en attente.</p>
          ) : (
            paymentQueue.map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-semibold text-[#F9FAFB]">
                    {order.type === "deposit" ? "Dépôt" : "Retrait"} ${formatMoney(order.amount)}
                  </p>
                  <p className="truncate text-[9.5px] text-[#6B7280]">{order.client_name} · {order.reference}</p>
                </div>
                <Badge tone={order.status === "pending" ? "warn" : "info"}>
                  {order.status === "awaiting_review" ? "À valider" : order.status === "approved" ? "À payer" : "En attente"}
                </Badge>
              </div>
            ))
          )}
        </section>
      </div>

      <div className="mt-3 border border-[#1F2937] bg-[#111827] px-4 py-3">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Raccourcis</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[
            { to: "/admin/trades", label: "Contrôle des trades" },
            { to: "/admin/clients", label: "Dossiers clients" },
            { to: "/admin/kyc", label: "Valider des KYC" },
            { to: "/admin/paiements", label: "Valider des paiements" },
            { to: "/admin/parametres", label: "PSP & CRM" },
            { to: "/admin/journal", label: "Journal d'audit" },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold text-[#9CA3AF] hover:border-[#C8A96A]/40 hover:text-[#F9FAFB]"
            >
              {item.label}
            </Link>
          ))}
        </div>
        {counts.openTickets > 0 && (
          <p className="mt-2 text-[10px] text-[#6B7280]">{counts.openTickets} ticket(s) support ouvert(s).</p>
        )}
      </div>
    </div>
  );
}