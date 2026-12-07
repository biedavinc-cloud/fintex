// Super admin: PSP credential vaults. Values are write-only from the browser's point of view.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { getPlatformSettings } from "@/lib/crm.server";
import { audit } from "@/lib/db.server";
import { PSP_VAULTS } from "@/lib/psp-catalog";
import { clearMarketConfigCache, marketFeedStatus, refreshMarketData } from "@/lib/market-data.server";
import { clearVaultField, saveVaultFields, testProvider, vaultReady, vaultStatus } from "@/lib/vault.server";

const PROVIDER = z.enum(PSP_VAULTS.map((vault) => vault.id));

// The staff role is re-read from the database: a stale session copy never grants vault access.
async function assertSuperAdmin(context) {
  const fresh = await context.getDb().asServiceRole.entities.User.get(context.user.id).catch(() => null);
  if (fresh?.role !== "admin" || fresh?.staff_role !== "super_admin") {
    throw Object.assign(new Error("Coffres-forts réservés aux super administrateurs"), { status: 403 });
  }
}

export const getVaults = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    return { ready: vaultReady(), entries: await vaultStatus() };
  });

export const saveVault = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ provider: PROVIDER, values: z.record(z.string(), z.string().max(500)) }))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    if (!vaultReady()) throw new Error("Le secret VAULT_KEY n'est pas configuré sur le Worker.");
    const saved = await saveVaultFields(data.provider, data.values, context.user.email);
    if (["twelvedata", "oanda"].includes(data.provider)) clearMarketConfigCache();
    await audit(context.user, "vault.save", data.provider, { fields: saved });
    return { saved };
  });

export const clearVault = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ provider: PROVIDER, field: z.string().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    await clearVaultField(data.provider, data.field);
    if (["twelvedata", "oanda"].includes(data.provider)) clearMarketConfigCache();
    await audit(context.user, "vault.clear", data.provider, { field: data.field });
    return { ok: true };
  });

export const testVault = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ provider: PROVIDER }))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    if (!vaultReady()) throw new Error("Le secret VAULT_KEY n'est pas configuré sur le Worker.");
    const settings = (await getPlatformSettings(context.getDb())) ?? {};
    try {
      const result = await testProvider(data.provider, settings);
      await audit(context.user, "vault.test", data.provider, { ok: result.ok });
      return result;
    } catch (error) {
      return { ok: false, message: `Test impossible : ${error?.message ?? "erreur réseau"}` };
    }
  });

// Market feed health (sources, last refresh, last error) and a forced refresh.
export const getMarketFeed = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    return marketFeedStatus();
  });

export const refreshMarketFeed = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    clearMarketConfigCache();
    await refreshMarketData({ force: true });
    return marketFeedStatus();
  });
