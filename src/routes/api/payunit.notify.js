// POST /api/payunit/notify — PayUnit payment notification. The payload is only used to find the order:
// the payment is re-read from PayUnit (status and amount) before anything is credited.
import { createFileRoute } from "@tanstack/react-router";
import { createStore } from "@/lib/entities.server";
import { confirmPayunitOrder } from "@/lib/deposits.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

async function readTransactionId(request) {
  const text = await request.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = Object.fromEntries(new URLSearchParams(text));
  }
  const data = body?.data ?? body;
  const id = data?.transaction_id ?? data?.transactionId ?? data?.t_id ?? new URL(request.url).searchParams.get("transaction_id");
  return typeof id === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(id) ? id : null;
}

export const Route = createFileRoute("/api/payunit/notify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const transactionId = await readTransactionId(request);
        if (!transactionId) return Response.json({ ok: false }, { status: 400 });
        const db = createStore({ service: true });
        const order = asList(await db.entities.PaymentOrder.filter({ psp_transaction_id: transactionId }, { limit: 1 }))[0];
        if (!order) return Response.json({ ok: false }, { status: 404 });
        try {
          const status = await confirmPayunitOrder(db, order);
          return Response.json({ ok: true, status });
        } catch (error) {
          console.error("payunit_notify", transactionId, error?.message ?? error);
          return Response.json({ ok: false }, { status: 502 });
        }
      },
    },
  },
});
