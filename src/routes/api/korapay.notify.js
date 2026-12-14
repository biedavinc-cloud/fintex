// POST /api/korapay/notify — Korapay webhook. The x-korapay-signature (HMAC-SHA256 of `data` with the secret
// key) must match; the charge is then re-read from Korapay (status, amount, currency) before any credit.
import { createFileRoute } from "@tanstack/react-router";
import { createStore } from "@/lib/entities.server";
import { confirmKorapayOrder } from "@/lib/deposits.server";
import { korapayVerifySignature } from "@/lib/korapay.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const Route = createFileRoute("/api/korapay/notify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json().catch(() => null);
        const data = body?.data;
        const reference = typeof data?.reference === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(data.reference) ? data.reference : null;
        if (!reference) return Response.json({ ok: false }, { status: 400 });
        if (!(await korapayVerifySignature(data, request.headers.get("x-korapay-signature")).catch(() => false))) {
          console.warn("korapay_notify_bad_signature", reference);
          return Response.json({ ok: false }, { status: 401 });
        }
        // Only charge events concern deposits; transfers and refunds are acknowledged.
        if (!String(body.event ?? "").startsWith("charge.")) return Response.json({ ok: true });
        const db = createStore({ service: true });
        const order = asList(await db.entities.PaymentOrder.filter({ psp_transaction_id: reference, provider: "korapay" }, { limit: 1 }))[0];
        if (!order) return Response.json({ ok: true, unknown: true });
        try {
          const status = await confirmKorapayOrder(db, order);
          return Response.json({ ok: true, status });
        } catch (error) {
          console.error("korapay_notify", reference, error?.message ?? error);
          return Response.json({ ok: false }, { status: 502 });
        }
      },
    },
  },
});
