import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { downloadCsv } from "@/lib/csv";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2, Search, Download } from "lucide-react";
import { adminListClients } from "@/lib/admin-fns";
import { formatMoney } from "@/lib/instruments";
import { formatDate } from "@/lib/format";
import { Badge, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/clients/")({
  head: () => ({ meta: [{ title: t("Clients · Back-office Fintex") }] }),
  component: ClientsPage,
});

const KYC = {
  not_started: { tone: "neutral", label: "Non soumis" },
  pending: { tone: "warn", label: "En attente" },
  approved: { tone: "up", label: "Validé" },
  rejected: { tone: "down", label: "Refusé" },
};

function ClientsPage() {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async (value) => {
    const data = await adminListClients({ data: { search: value } });
    setRows(data);
  }, []);

  useEffect(() => {
    load("");
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => load(search).catch(() => {}), 350);
    return () => clearTimeout(timer);
  }, [search, load]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Portefeuille clients</p>
          <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Dossiers clients</h1>
        </div>
        <div className="flex items-end gap-2">
          <button
            type="button"
            disabled={!rows?.length}
            onClick={() => downloadCsv(`clients-${new Date().toISOString().slice(0, 10)}.csv`, rows, [
              { label: "Nom", value: "full_name" },
              { label: "E-mail", value: "email" },
              { label: "Pays", value: "country" },
              { label: "Téléphone", value: "phone" },
              { label: "KYC", value: "kyc_status" },
              { label: "Solde", value: "balance" },
              { label: "Dépôts", value: "deposit_total" },
              { label: "Inscription", value: "created_date" },
            ])}
            className="inline-flex items-center gap-1.5 border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        <div className="w-full max-w-[280px]">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
            <TextField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nom, e-mail ou pays"
              className="pl-8"
            />
          </div>
        </div>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto border border-[#1F2937] bg-[#111827]">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#1F2937] text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
              <th className="px-4 py-2.5 font-semibold">Client</th>
              <th className="px-4 py-2.5 font-semibold">Pays</th>
              <th className="px-4 py-2.5 font-semibold">KYC</th>
              <th className="px-4 py-2.5 font-semibold">Dépôts</th>
              <th className="px-4 py-2.5 font-semibold">Solde</th>
              <th className="px-4 py-2.5 font-semibold">Inscription</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {!rows ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin text-[#10B981]" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[11px] text-[#6B7280]">Aucun client trouvé.</td>
              </tr>
            ) : (
              rows.map((row) => {
                const kyc = KYC[row.kyc_status] ?? KYC.not_started;
                return (
                  <tr key={row.id} className="border-b border-[#1F2937]/60 text-[11.5px] text-[#D1D5DB] last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-[#F9FAFB]">{row.full_name}</p>
                      <p className="text-[9.5px] text-[#6B7280]">{row.email}</p>
                    </td>
                    <td className="px-4 py-2.5">{row.country}</td>
                    <td className="px-4 py-2.5"><Badge tone={kyc.tone}>{kyc.label}</Badge></td>
                    <td className="tnum px-4 py-2.5">${formatMoney(row.deposit_total)}</td>
                    <td className="tnum px-4 py-2.5">${formatMoney(row.balance)}</td>
                    <td className="px-4 py-2.5 text-[10.5px] text-[#9CA3AF]">{formatDate(row.created_date)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        to="/admin/clients/$clientId"
                        params={{ clientId: row.id }}
                        className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#C8A96A] hover:text-[#F9FAFB]"
                      >
                        Ouvrir
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}