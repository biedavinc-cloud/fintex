import { t, uiLocale } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { toast } from "@/lib/toast";
import { aiAdminStatus, aiListModels, aiSaveConfig } from "@/lib/ai-fns";
import { Badge, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/ia")({
  head: () => ({ meta: [{ title: t("Analyste IA · Back-office Fintex") }] }),
  component: AiAdmin,
});

// Super admin: connects Google Gemini (API key from Google AI Studio, stored encrypted) and picks the model
// among those the key can actually use.
function AiAdmin() {
  const [status, setStatus] = useState(null);
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState([]);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState("");
  const load = () =>
    aiAdminStatus()
      .then((value) => {
        setStatus(value);
        if (value.model) setModel(value.model);
      })
      .catch((err) => toast.error(err?.message || "Chargement impossible"));
  useEffect(() => {
    load();
  }, []);

  const fetchModels = async () => {
    setBusy("models");
    try {
      const list = await aiListModels({ data: { api_key: apiKey || undefined } });
      setModels(list);
      if (!model && list[0]) setModel(list[0].id);
      toast.success(`${list.length} modèles disponibles pour cette clé.`);
    } catch (err) {
      toast.error(err?.message || "Clé refusée");
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    setBusy("save");
    try {
      await aiSaveConfig({ data: { api_key: apiKey || undefined, model } });
      setApiKey("");
      toast.success("Analyste IA activé");
      load();
    } catch (err) {
      toast.error(err?.message || "Enregistrement impossible");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="max-w-[760px]">
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Intelligence artificielle</p>
      <h1 className="mt-1 flex items-center gap-2 font-display text-[22px] font-bold text-ui-strong">
        <Sparkles className="h-5 w-5 text-[#10B981]" /> Analyste IA · Google Gemini
      </h1>
      <p className="mt-1 text-[11.5px] leading-relaxed text-ui-muted">
        Les analyses des clients (page « Analyste IA ») sont générées par Gemini à partir des bougies et cotations réelles de la plateforme. Créez une
        clé sur Google AI Studio (aistudio.google.com), puis choisissez le modèle le plus avancé disponible : la liste vient directement de Google.
      </p>
      <div className="mt-4 border border-ui-line bg-ui-panel px-4 py-4">
        <p className="text-[11.5px]">
          Statut :{" "}
          {status?.configured ? <Badge tone="up">Actif · {status.model}</Badge> : <Badge tone="neutral">Non connecté</Badge>}
          {status?.keyHint && <span className="ml-2 text-ui-subtle">clé {status.keyHint}</span>}
        </p>
        {status?.usage && (
          <p className="mt-1 text-[10.5px] text-ui-subtle">
            30 jours : {status.usage.n} analyses · dernière {status.usage.last ? new Date(status.usage.last).toLocaleString(uiLocale()) : "—"}
          </p>
        )}
        <div className="mt-3 grid gap-3">
          <TextField
            label={status?.configured ? "Nouvelle clé API (laisser vide pour conserver)" : "Clé API Gemini"}
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
          <div className="flex flex-wrap items-end gap-2">
            <GhostButton onClick={fetchModels} disabled={busy === "models"}>
              {busy === "models" ? "Vérification…" : "Vérifier la clé et lister les modèles"}
            </GhostButton>
          </div>
          {(models.length > 0 || model) && (
            <SelectField label="Modèle" value={model} onChange={(event) => setModel(event.target.value)}>
              {!models.some((item) => item.id === model) && model && <option value={model}>{model}</option>}
              {models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({item.id})
                </option>
              ))}
            </SelectField>
          )}
          <PrimaryButton onClick={save} disabled={!model || busy === "save"}>
            {busy === "save" ? "Enregistrement…" : "Enregistrer et activer"}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
