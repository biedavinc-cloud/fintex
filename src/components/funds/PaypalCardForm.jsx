import { useEffect, useRef, useState } from "react";
import { CreditCard, Lock } from "lucide-react";
import { checkMyPayunitOrder, getPaypalCardConfig } from "@/lib/payments-fns";

// Card payment embedded in the page (no redirection, no PayPal account): PayPal Card Fields when the merchant
// account is eligible (advanced card processing), otherwise PayPal's inline card form (card button only).
// The card data never touches our servers: the fields are PayPal iframes. The deposit is credited only once
// the server has captured the payment with PayPal.
let sdkPromise = null;
function loadSdk(clientId) {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.paypal?.CardFields || window.paypal?.Buttons) return Promise.resolve(window.paypal);
  sdkPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const params = new URLSearchParams({
      "client-id": clientId,
      components: "card-fields,buttons",
      currency: "USD",
      intent: "capture",
      "enable-funding": "card",
      "disable-funding": "paypal,paylater,venmo,credit",
    });
    script.src = `https://www.paypal.com/sdk/js?${params}`;
    script.async = true;
    script.onload = () => resolve(window.paypal);
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("Le module de paiement sécurisé n'a pas pu être chargé."));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

const FIELD_STYLE = {
  input: { "font-size": "14px", "font-family": "Inter, system-ui, sans-serif", color: "#0B1220", padding: "10px 12px" },
  ".invalid": { color: "#DC2626" },
};

export default function PaypalCardForm({ order, onPaid }) {
  const [mode, setMode] = useState("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [holder, setHolder] = useState("");
  const cardFields = useRef(null);
  const refs = { number: useRef(null), expiry: useRef(null), cvv: useRef(null), button: useRef(null) };

  const finish = async () => {
    const result = await checkMyPayunitOrder({ data: { orderId: order.id } });
    if (result.status === "completed") onPaid?.(result);
    else if (result.status === "awaiting_review") setError("Paiement reçu : montant à vérifier par le desk avant crédit.");
    else setError("Le paiement n'a pas été confirmé par la banque. Aucun montant n'a été débité.");
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { clientId } = await getPaypalCardConfig();
        const paypal = await loadSdk(clientId);
        if (cancelled) return;
        const createOrder = async () => order.paypal_order_id;
        const onError = (caught) => {
          setBusy(false);
          setError(caught?.message ? "Paiement refusé : vérifiez les informations de la carte ou utilisez une autre carte." : "Paiement impossible.");
        };
        const fields = paypal.CardFields?.({
          createOrder,
          onApprove: async () => {
            try {
              await finish();
            } finally {
              setBusy(false);
            }
          },
          onError,
          style: FIELD_STYLE,
        });
        if (fields?.isEligible()) {
          cardFields.current = fields;
          setMode("fields");
          // Mount after render.
          setTimeout(() => {
            if (cancelled) return;
            fields.NumberField({ placeholder: "1234 5678 9012 3456" }).render(refs.number.current);
            fields.ExpiryField({ placeholder: "MM / AA" }).render(refs.expiry.current);
            fields.CVVField({ placeholder: "CVV" }).render(refs.cvv.current);
          }, 0);
          return;
        }
        // Fallback: PayPal's inline card form (expands in the page, guest checkout, no PayPal account).
        const button = paypal.Buttons?.({
          fundingSource: paypal.FUNDING.CARD,
          style: { layout: "vertical", label: "pay", height: 44 },
          createOrder,
          onApprove: async () => finish(),
          onError,
        });
        if (button?.isEligible()) {
          setMode("button");
          setTimeout(() => !cancelled && button.render(refs.button.current), 0);
          return;
        }
        setMode("unavailable");
      } catch (caught) {
        if (!cancelled) {
          setMode("unavailable");
          setError(caught?.message ?? "Paiement par carte indisponible.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [order.id]);

  const pay = async () => {
    if (!cardFields.current || busy) return;
    setError("");
    const state = await cardFields.current.getState().catch(() => null);
    if (state && !state.isFormValid) {
      setError("Vérifiez le numéro de carte, la date d'expiration et le CVV.");
      return;
    }
    setBusy(true);
    cardFields.current.submit({ cardholderName: holder.trim() || undefined }).catch((caught) => {
      setBusy(false);
      setError(caught?.message ? "Paiement refusé : vérifiez les informations de la carte ou utilisez une autre carte." : "Paiement impossible.");
    });
  };

  const box = "min-h-[44px] rounded-[6px] border border-ui-line bg-white";
  return (
    <div className="border-t border-ui-line px-4 py-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-ui-strong">
          <CreditCard className="h-4 w-4 text-[#10B981]" /> Paiement par carte · ${Number(order.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}
        </p>
        <span className="flex items-center gap-1 text-[10px] text-ui-subtle">
          <Lock className="h-3 w-3" /> Visa · Mastercard · Amex
        </span>
      </div>

      {mode === "loading" && <p className="py-4 text-[11px] text-ui-subtle">Chargement du formulaire sécurisé…</p>}

      {mode === "fields" && (
        <div className="grid max-w-[460px] gap-2.5">
          <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">
            Titulaire de la carte
            <input
              value={holder}
              onChange={(event) => setHolder(event.target.value)}
              autoComplete="cc-name"
              className="mt-1 h-[44px] w-full rounded-[6px] border border-ui-line bg-white px-3 text-[14px] normal-case tracking-normal text-[#0B1220] outline-none"
              placeholder="Nom tel qu'indiqué sur la carte"
            />
          </label>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">Numéro de carte</p>
            <div ref={refs.number} className={`mt-1 ${box}`} />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">Expiration</p>
              <div ref={refs.expiry} className={`mt-1 ${box}`} />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ui-subtle">CVV</p>
              <div ref={refs.cvv} className={`mt-1 ${box}`} />
            </div>
          </div>
          <button
            type="button"
            onClick={pay}
            disabled={busy}
            className="mt-1 h-[44px] rounded-[6px] bg-[#10B981] text-[13px] font-bold text-[#06241A] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "Paiement en cours…" : `Payer $${Number(order.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
          </button>
        </div>
      )}

      {mode === "button" && <div ref={refs.button} className="max-w-[460px]" />}

      {mode === "unavailable" && !error && (
        <p className="text-[11px] text-[#F59E0B]">Le paiement par carte n'est pas disponible pour le moment. Choisissez un autre moyen de paiement.</p>
      )}

      {error && <p className="mt-2 text-[11px] text-[#EF4444]">{error}</p>}
      <p className="mt-2.5 text-[10px] leading-relaxed text-ui-subtle">
        Paiement chiffré opéré par PayPal : vos données de carte ne transitent pas par Fintex Capital. La validation 3-D Secure de
        votre banque peut s'afficher dans cette page.
      </p>
    </div>
  );
}
