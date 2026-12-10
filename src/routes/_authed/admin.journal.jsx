import { t, uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Loader2, Search } from "lucide-react";
import { adminAuditLog } from "@/lib/admin-fns";
import { downloadCsv } from "@/lib/csv";

export const Route = createFileRoute("/_authed/admin/journal")({
  head: () => ({ meta: [{ title: t("Journal d'audit · Back-office Fintex") }] }),
  component: AuditJournal,
});

const fmt = (value) => new Date(value).toLocaleString(uiLocale(), { dateStyle: "short", timeStyle: "medium" });

// Every sensitive action of the back-office and of the platform (credits, KYC, settings, sign-in factors…).
function AuditJournal() {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [more, setMore] = useState(true);

  const load = useCallback(async (term, before) => {
    try {
      const result = await adminAuditLog({ data: { search: term || undefined, before } });
      setRows((prev) => (before ? [...(prev ?? []), ...result] : result));
      setMore(result.length === 200);
      setError("");
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => load(search), 300);
    return () => clearTimeout(timer);
  }, [search, load]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Conformité</p>
          <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Journal d'audit</h1>
          <p className="mt-1 text-[11px] text-[#9CA3AF]">Toutes les actions sensibles : crédits, validations, paramètres, accès, bots, protections.</p>
        </div>
        <button
          type="button"
          disabled={!rows?.length}
          onClick={() =>
            downloadCsv(`journal-audit-${new Date().toISOString().slice(0, 10)}.csv`, rows, [
              { label: "Date", value: "created_at" },
              { label: "Auteur", value: "actor_email" },
              { label: "Action", value: "action" },
              { label: "Cible", value: "target" },
              { label: "Détails", value: (row) => JSON.stringify(row.meta ?? {}) },
            ])
          }
          className="inline-flex items-center gap-1.5 border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" /> Exporter CSV
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2 border border-[#1F2937] bg-[#111827] px-3 py-2">
        <Search className="h-3.5 w-3.5 text-[#6B7280]" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher un auteur, une action, un identifiant…"
          className="w-full bg-transparent text-[11.5px] text-[#F9FAFB] placeholder:text-[#6B7280] focus:outline-none"
        />
      </div>

      {error && <p className="mt-3 text-[11.5px] text-[#EF4444]">{error}</p>}
      {!rows ? (
        <div className="grid place-items-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
        </div>
      ) : (
        <div className="mt-2 overflow-x-auto border border-[#1F2937] bg-[#111827]">
          <table className="w-full min-w-[760px] text-[11px]">
            <thead>
              <tr className="border-b border-[#1F2937] text-left text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Auteur</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Cible</th>
                <th className="px-3 py-2">Détails</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-[#1F2937]/60 align-top last:border-0">
                  <td className="tnum whitespace-nowrap px-3 py-1.5 text-[#9CA3AF]">{fmt(row.created_at)}</td>
                  <td className="px-3 py-1.5 text-[#D1D5DB]">{row.actor_email ?? "système"}</td>
                  <td className="px-3 py-1.5 font-semibold text-[#F9FAFB]">{row.action}</td>
                  <td className="max-w-[160px] truncate px-3 py-1.5 text-[#6B7280]" title={row.target ?? ""}>
                    {row.target ?? "—"}
                  </td>
                  <td className="max-w-[360px] px-3 py-1.5 text-[10px] text-[#6B7280]">
                    <span className="line-clamp-2 break-all">{row.meta && Object.keys(row.meta).length ? JSON.stringify(row.meta) : "—"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucune entrée.</p>}
          {more && rows.length > 0 && (
            <button
              type="button"
              onClick={() => load(search, rows[rows.length - 1].created_at)}
              className="w-full border-t border-[#1F2937] py-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#C8A96A]"
            >
              Charger plus
            </button>
          )}
        </div>
      )}
    </div>
  );
}
