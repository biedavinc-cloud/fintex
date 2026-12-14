// POST /api/zota/notify — Zota callback. The SHA-256 signature must match; the order status is then re-read
// from Zota before any credit. Zota retries every 10 minutes until it gets HTTP 200.
import { createFileRoute } from "@tanstack/react-router";
import { createStore } from "@/lib/entities.server";
import { confirmZotaOrder } from "@/lib/deposits.server";
import { zotaVerifyCallback } from "@/lib/zota.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const Route = createFileRoute("/api/zota/notify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json().catch(() => null);
        const merchantOrderId = typeof body?.merchantOrderID === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(body.merchantOrderID) ? body.merchantOrderID : null;
        if (!merchantOrderId) return Response.json({ ok: false }, { status: 400 });
        if (!(await zotaVerifyCallback(body).catch(() => false))) {
          console.warn("zota_notify_bad_signature", merchantOrderId);
          return Response.json({ ok: false }, { status: 401 });
        }
        const db = createStore({ service: true });
        const order = asList(await db.entities.PaymentOrder.filter({ psp_transaction_id: merchantOrderId, provider: "zota" }, { limit: 1 }))[0];
        if (!order) return Response.json({ ok: true, unknown: true });
        try {
          const status = await confirmZotaOrder(db, order);
          return Response.json({ ok: true, status });
        } catch (error) {
          console.error("zota_notify", merchantOrderId, error?.message ?? error);
          return Response.json({ ok: false }, { status: 502 });
        }
      },
    },
  },
});
