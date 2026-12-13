// CRM connector catalogue, shared by the back-office (labels, forms) and the server (adapters).
// Adding a CRM = adding an adapter in lib/crm/adapters.server.js and an entry here; the platform core
// (events, outbox, REST API, permissions) does not change.

export const CRM_EVENT_GROUPS = [
  { group: "Clients", events: ["client.registered", "client.profile_completed", "client.updated", "client.assigned", "client.online", "client.offline"] },
  { group: "KYC", events: ["kyc.submitted", "kyc.approved", "kyc.rejected"] },
  { group: "Comptes", events: ["account.created", "account.updated", "balance.adjusted", "bonus.credited"] },
  {
    group: "Paiements",
    events: [
      "deposit.requested",
      "deposit.completed",
      "deposit.rejected",
      "withdrawal.requested",
      "withdrawal.approved",
      "withdrawal.completed",
      "withdrawal.rejected",
    ],
  },
  { group: "Trading", events: ["trade.first", "trade.opened", "trade.closed", "position.margin_call", "position.stop_out"] },
  {
    group: "Partenaires",
    events: [
      "partner.applied",
      "partner.approved",
      "partner.client_attributed",
      "partner.client_qualified",
      "partner.level_changed",
      "partner.month_closed",
      "partner.withdrawal_requested",
      "partner.withdrawal_updated",
    ],
  },
  {
    group: "Relation client",
    events: ["note.created", "task.created", "task.updated", "message.sent", "message.received", "call.logged", "crm.request.pending", "crm.request.resolved"],
  },
];

export const CRM_EVENTS = CRM_EVENT_GROUPS.flatMap((group) => group.events);

export const CRM_PROVIDERS = [
  {
    id: "atlas",
    label: "Atlas CRM",
    site: "https://atlas.liafrik.com",
    description:
      "Atlas CRM (Liafrik) : événements signés poussés vers l'URL de webhook fournie par Atlas, API REST Fintex pour les actions de vos agents.",
    auth: ["bearer", "header", "none"],
  },
  { id: "generic", label: "CRM personnalisé", description: "Tout CRM ou middleware capable de recevoir un webhook HTTPS et d'appeler une API REST.", auth: ["none", "bearer", "header"] },
  { id: "zapier", label: "Zapier", description: "Catch Hook Zapier : charge utile aplatie, champs directement utilisables dans vos Zaps.", auth: ["none"] },
  { id: "make", label: "Make", description: "Webhook personnalisé Make (Integromat).", auth: ["none"] },
  { id: "hubspot", label: "HubSpot (workflow webhook)", description: "Workflow HubSpot déclenché par webhook, ou application privée appelant l'API Fintex.", auth: ["none", "bearer"] },
];

export const providerOf = (id) => CRM_PROVIDERS.find((provider) => provider.id === id) ?? CRM_PROVIDERS[1];

// Permissions of an inbound API key. A key gets the scopes of its role; the connection's finance mode decides
// whether sensitive actions run directly or wait for a back-office confirmation.
export const CRM_SCOPES = {
  "clients:read": "Lire les clients, comptes, soldes, positions, historique",
  "presence:read": "Voir le statut en ligne des traders",
  "notes:write": "Créer des notes",
  "tasks:write": "Créer et mettre à jour des tâches",
  "messages:write": "Contacter les traders (e-mail, WhatsApp, notification)",
  "clients:assign": "Assigner un client à un agent",
  "finance:read": "Lire dépôts, retraits et transactions",
  "kyc:review": "Valider ou refuser un document KYC",
  "payments:review": "Valider, approuver, payer ou refuser un dépôt / retrait",
  "accounts:write": "Ouvrir un compte, changer le type de compte, sans swap",
  "accounts:credit": "Créditer ou débiter un compte",
  "clients:status": "Suspendre ou réactiver un client",
};

export const CRM_ROLES = {
  agent: {
    label: "Agent",
    scopes: ["clients:read", "presence:read", "notes:write", "tasks:write", "messages:write"],
  },
  manager: {
    label: "Manager",
    scopes: ["clients:read", "presence:read", "notes:write", "tasks:write", "messages:write", "clients:assign", "finance:read", "kyc:review", "payments:review", "accounts:write"],
  },
  admin: { label: "Administrateur CRM", scopes: Object.keys(CRM_SCOPES) },
};

// Actions that move money or decide compliance: with finance mode "desk_confirm" (default) the CRM request is
// queued and executed only once a back-office staff member confirms it.
export const SENSITIVE_ACTIONS = ["kyc.review", "payments.review", "accounts.credit", "clients.status"];
