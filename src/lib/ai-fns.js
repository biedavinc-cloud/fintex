// Gemini market analyst: configuration (super admin) and analyses (clients).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

function assertSuperAdmin(context) {
  if (context.user?.role !== "admin" || context.user.staff_role !== "super_admin") {
    throw Object.assign(new Error("Réservé au super administrateur"), { status: 403 });
  }
}

export const aiAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertSuperAdmin(context);
    const { aiConfig } = await import("@/lib/ai.server");
    const { query } = await import("@/lib/db.server");
    const config = await aiConfig();
    const usage = await query(
      "select count(*)::int as n, max(created_date) as last from records where entity = 'AiAnalysis' and created_date > now() - interval '30 days'"
    );
    return { configured: Boolean(config.apiKey && config.model), model: config.model, keyHint: config.apiKey ? `••••${config.apiKey.slice(-4)}` : "", usage: usage[0] };
  });

// Lists the models the key can use (also validates the key against Google).
export const aiListModels = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ api_key: z.string().trim().max(200).optional() }))
  .handler(async ({ data, context }) => {
    assertSuperAdmin(context);
    const { aiConfig, listGeminiModels } = await import("@/lib/ai.server");
    const key = data.api_key || (await aiConfig()).apiKey;
    if (!key) throw new Error("Saisissez la clé API Gemini (Google AI Studio).");
    return listGeminiModels(key);
  });

export const aiSaveConfig = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ api_key: z.string().trim().max(200).optional(), model: z.string().trim().min(3).max(120).regex(/^[a-z0-9.-]+$/) }))
  .handler(async ({ data, context }) => {
    assertSuperAdmin(context);
    const { aiConfig, listGeminiModels } = await import("@/lib/ai.server");
    const { storeSecret } = await import("@/lib/vault.server");
    const { audit } = await import("@/lib/db.server");
    const key = data.api_key || (await aiConfig()).apiKey;
    if (!key) throw new Error("Saisissez la clé API Gemini.");
    const models = await listGeminiModels(key);
    if (!models.some((model) => model.id === data.model)) throw new Error("Ce modèle n'est pas disponible pour cette clé.");
    // A real call before saving: a model can be listed yet refused (e.g. Gemini 4 Argon needs the paid tier).
    const probe = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(data.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with the single word OK." }] }], generationConfig: { maxOutputTokens: 256 } }),
      signal: AbortSignal.timeout(60000),
    });
    if (!probe.ok) {
      const body = await probe.json().catch(() => ({}));
      throw new Error(
        `Google refuse ce modèle pour cette clé (${body?.error?.status ?? probe.status}) : ${body?.error?.message ?? ""} Activez la facturation sur Google AI Studio ou choisissez un autre modèle.`.trim()
      );
    }
    if (data.api_key) await storeSecret("gemini", "api_key", data.api_key, context.user.email);
    await storeSecret("gemini", "model", data.model, context.user.email);
    await audit(context.user, "ai.config", "gemini", { model: data.model });
    return { model: data.model };
  });

export const aiAvailable = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async () => {
    const { aiConfig } = await import("@/lib/ai.server");
    const config = await aiConfig();
    return { available: Boolean(config.apiKey && config.model), model: config.model || null };
  });

export const aiAnalyze = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ symbol: z.string().min(2).max(20), timeframe: z.enum(["M15", "H1", "H4", "D1"]) }))
  .handler(async ({ data, context }) => {
    const { analyzeMarket } = await import("@/lib/ai.server");
    const { getLang } = await import("@/i18n/core");
    return analyzeMarket({ symbol: data.symbol, timeframe: data.timeframe, lang: getLang(), userId: context.user.id });
  });
