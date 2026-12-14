// POST /api/cpay/notify — CPAY callback URL (set in app.cpay.world › Settings › Callback Url).
// CPAY encrypts callbacks per wallet, so the body is never read or trusted: the call only wakes up the
// confirmation of open CPAY deposits, each one re-read from the CPAY API with the merchant's keys.
import { createFileRoute } from "@tanstack/react-router";
import { createStore } from "@/lib/entities.server";
import { confirmCpayOrder } from "@/lib/deposits.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);
let lastRun = 0;

export const Route = createFileRoute("/api/cpay/notify")({
  server: {
    handlers: {
      POST: async () => {
        // At most one re-check every 10 s per isolate, whatever the number of callbacks.
        if (Date.now() - lastRun < 10_000) return Response.json({ ok: true, queued: true });
        lastRun = Date.now();
        const db = createStore({ service: true });
        const open = asList(await db.entities.PaymentOrder.filter({ provider: "cpay", status: "pending" }, { limit: 20 })).filter(
          (order) => order.psp_transaction_id && Date.now() - Date.parse(order.created_date) < 86_400_000
        );
        let credited = 0;
        for (const order of open) {
          try {
            if ((await confirmCpayOrder(db, order)) === "completed") credited += 1;
          } catch (error) {
            console.error("cpay_notify", order.reference, error?.message ?? error);
          }
        }
        return Response.json({ ok: true, checked: open.length, credited });
      },
    },
  },
});
