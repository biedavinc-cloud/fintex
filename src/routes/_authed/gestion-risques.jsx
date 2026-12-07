import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { db } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import { formatMoney, formatPrice, getInstrument, requiredMargin } from "@/lib/instruments";
import { useTradingState } from "@/hooks/useTradingState";
import { updatePositionRisk } from "@/lib/server-fns";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { GhostButton, PrimaryButton, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/gestion-risques")({
  head: () => ({ meta: [{ title: t("Gestion des risques · Fintex Capital") }] }),
  component: RiskPage,
});

const pref = (user, key, fallback) => user?.[key] ?? user?.data?.[key] ?? fallback;

function RiskPage() {
  const { user, refresh } = useAuth();
  const { account, open, reload } = useTradingState();
  const [settings, setSettings] = useState({
    risk_per_trade: "1",
    max_daily_loss: "500",
    default_sl_pips: "300",
    default_tp_pips: "600",
  });
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setSettings({
      risk_per_trade: String(pref(user, "risk_per_trade", 1)),
      max_daily_loss: String(pref(user, "max_daily_loss", 500)),
      default_sl_pips: String(pref(user, "default_sl_pips", 300)),
      default_tp_pips: String(pref(user, "default_tp_pips", 600)),
    });
  }, [user]);

  useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev };
      open.forEach((position) => {
        if (!next[position.id]) {
          next[position.id] = {
            sl: position.stop_loss ? String(position.stop_loss) : "",
            tp: position.take_profit ? String(position.take_profit) : "",
          };
        }
      });
      return next;
    });
  }, [open]);

  const balance = account?.balance ?? 0;
  const usedMargin = open.reduce(
    (sum, position) => sum + requiredMargin(position.symbol, position.lots, position.entry_price),
    0
  );
  const riskAmount = (balance * Number(settings.risk_per_trade || 0)) / 100;

  const saveSettings = async () => {
    setBusy(true);
    try {
      await db.auth.updateMe({
        risk_per_trade: Number(settings.risk_per_trade) || 0,
        max_daily_loss: Number(settings.max_daily_loss) || 0,
        default_sl_pips: Number(settings.default_sl_pips) || 0,
        default_tp_pips: Number(settings.default_tp_pips) || 0,
      });
      await refresh();
      toast.success("Paramètres de risque enregistrés");
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const savePosition = async (position) => {
    const draft = drafts[position.id] ?? { sl: "", tp: "" };
    try {
      await updatePositionRisk({
        data: {
          positionId: position.id,
          stop_loss: draft.sl ? Number(draft.sl) : null,
          take_profit: draft.tp ? Number(draft.tp) : null,
        },
      });
      await reload();
      toast.success(`Niveaux mis à jour sur ${position.symbol}`);
    } catch (error) {
      toast.error(error?.message || "Mise à jour impossible");
    }
  };

  const applyDefaults = async () => {
    if (!open.length) {
      toast.error("Aucune position ouverte");
      return;
    }
    setBusy(true);
    try {
      await Promise.all(
        open.map((position) => {
          const inst = getInstrument(position.symbol);
          if (!inst) return null;
          const slDistance = Number(settings.default_sl_pips || 0) * inst.pipSize;
          const tpDistance = Number(settings.default_tp_pips || 0) * inst.pipSize;
          const isLong = position.side === "buy";
          return updatePositionRisk({
            data: {
              positionId: position.id,
              stop_loss: Number((position.entry_price + (isLong ? -slDistance : slDistance)).toFixed(6)),
              take_profit: Number((position.entry_price + (isLong ? tpDistance : -tpDistance)).toFixed(6)),
            },
          });
        })
      );
      await reload();
      setDrafts({});
      toast.success("Niveaux par défaut appliqués à toutes les positions");
    } catch (error) {
      toast.error(error?.message || "Application impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Protection du capital"
        title="Gestion des risques"
        subtitle="Définissez vos limites et vos niveaux automatiques de stop-loss et take-profit. Ils sont exécutés dès que le marché les atteint."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Solde" value={`$${formatMoney(balance)}`} />
        <StatCard label="Risque par trade" value={`$${formatMoney(riskAmount)}`} hint={`${settings.risk_per_trade}% du capital`} tone="down" />
        <StatCard label="Perte max journalière" value={`$${formatMoney(Number(settings.max_daily_loss) || 0)}`} />
        <StatCard label="Marge utilisée" value={`$${formatMoney(usedMargin)}`} hint={`${open.length} position(s) ouverte(s)`} />
      </div>

      <p className="mt-3 border border-[#1F2937] bg-[#111827] px-4 py-2.5 text-[11px] leading-relaxed text-[#9CA3AF]">
        Protection du compte : appel de marge à 100 % de niveau de marge, stop-out à 50 % (vos positions les plus
        perdantes sont alors clôturées automatiquement). Votre solde ne peut jamais devenir négatif.
      </p>

      <div className="mt-3 grid gap-3 lg:grid-cols-[0.9fr_1.1fr]">
        <Panel title="Paramètres par défaut" subtitle="Enregistrés sur votre profil">
          <div className="space-y-3">
            <TextField
              label="Risque par trade (%)"
              type="number"
              step="0.1"
              min="0.1"
              max="10"
              value={settings.risk_per_trade}
              onChange={(event) => setSettings({ ...settings, risk_per_trade: event.target.value })}
            />
            <TextField
              label="Perte maximale journalière (USD)"
              type="number"
              step="50"
              min="0"
              value={settings.max_daily_loss}
              onChange={(event) => setSettings({ ...settings, max_daily_loss: event.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Stop-loss (pips)"
                type="number"
                min="0"
                value={settings.default_sl_pips}
                onChange={(event) => setSettings({ ...settings, default_sl_pips: event.target.value })}
              />
              <TextField
                label="Take-profit (pips)"
                type="number"
                min="0"
                value={settings.default_tp_pips}
                onChange={(event) => setSettings({ ...settings, default_tp_pips: event.target.value })}
              />
            </div>
            <div className="flex gap-2">
              <PrimaryButton className="flex-1" disabled={busy} onClick={saveSettings}>
                {busy ? "Enregistrement…" : "Enregistrer"}
              </PrimaryButton>
              <GhostButton onClick={applyDefaults} disabled={busy}>
                Appliquer aux positions
              </GhostButton>
            </div>
            <p className="text-[10px] leading-relaxed text-[#6B7280]">
              Les positions sont clôturées automatiquement au prix de marché dès qu'un niveau est franchi.
            </p>
          </div>
        </Panel>

        <Panel title="Protection par position" subtitle={`${open.length} position(s) ouverte(s)`} bodyClassName="">
          {open.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucune position ouverte à protéger.</p>
          ) : (
            open.map((position) => {
              const inst = getInstrument(position.symbol);
              const draft = drafts[position.id] ?? { sl: "", tp: "" };
              return (
                <div key={position.id} className="border-b border-[#1F2937]/70 px-4 py-3 last:border-0">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{position.symbol}</p>
                      <p className="text-[9.5px] text-[#6B7280]">
                        {position.side === "buy" ? "Achat" : "Vente"} · {position.lots} lot(s) · entrée{" "}
                        {formatPrice(position.entry_price, inst?.digits ?? 2)}
                      </p>
                    </div>
                    <GhostButton className="px-2.5 py-1 text-[9.5px]" onClick={() => savePosition(position)}>
                      Enregistrer
                    </GhostButton>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <TextField
                      label="Stop-loss"
                      type="number"
                      step="any"
                      value={draft.sl}
                      placeholder="Non défini"
                      onChange={(event) =>
                        setDrafts({ ...drafts, [position.id]: { ...draft, sl: event.target.value } })
                      }
                    />
                    <TextField
                      label="Take-profit"
                      type="number"
                      step="any"
                      value={draft.tp}
                      placeholder="Non défini"
                      onChange={(event) =>
                        setDrafts({ ...drafts, [position.id]: { ...draft, tp: event.target.value } })
                      }
                    />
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