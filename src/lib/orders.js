// Fields the client may see on their own orders (staff identities and internal notes stay in the back-office).
const CLIENT_FIELDS = [
  "id", "type", "amount", "credited_amount", "provider", "status", "reference", "external_ref", "destination",
  "admin_note", "created_date", "declared_at", "approved_at", "paid_at", "reviewed_at", "payout_ref", "instructions",
  "checkout_url", "paypal_order_id", "paypal_card", "amount_xaf", "psp_status", "payout_details",
];
export const clientOrderView = (order) => Object.fromEntries(CLIENT_FIELDS.filter((key) => key in order).map((key) => [key, order[key]]));


// Steps shown to the client for an order, with the index of the current one.
export function orderSteps(order) {
  if (order.type === "deposit") {
    return [
      { key: "pending", label: "Demande créée", at: order.created_date },
      { key: "awaiting_review", label: "Paiement déclaré", at: order.declared_at },
      { key: "completed", label: "Fonds crédités", at: order.reviewed_at },
    ];
  }
  return [
    { key: "pending", label: "Demande reçue", at: order.created_date },
    { key: "approved", label: "Approuvé", at: order.approved_at },
    { key: "completed", label: "Paiement envoyé", at: order.paid_at ?? order.reviewed_at },
  ];
}
