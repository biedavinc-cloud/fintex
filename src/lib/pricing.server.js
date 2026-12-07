// Loads the desk pricing (PlatformSetting.pricing) into lib/pricing.js on the server, at most every 30 s per
// isolate. Called before every request is handled, so quotes, orders, closes and the risk sweep all use it.
import { createStore } from "@/lib/entities.server";
import { getPricing, setPricing } from "@/lib/pricing";

let loadedAt = 0;
let inflight = null;

export async function ensurePricing({ force = false } = {}) {
  if (!force && Date.now() - loadedAt < 30_000) return getPricing();
  if (!inflight) {
    inflight = (async () => {
      try {
        const service = createStore({ service: true });
        const rows = await service.entities.PlatformSetting.list("-created_date", 1);
        const settings = (Array.isArray(rows) ? rows : rows?.items ?? [])[0];
        setPricing(settings?.pricing ?? null);
        loadedAt = Date.now();
      } catch (error) {
        console.error("pricing_load_failed", error?.message ?? error);
      } finally {
        inflight = null;
      }
    })();
  }
  await inflight;
  return getPricing();
}
