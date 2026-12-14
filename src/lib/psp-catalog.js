// PSP credential vaults (super admin). Field lists follow each provider's official API documentation:
//
// PayPal REST — https://developer.paypal.com/api/rest/ : an app's client ID + client secret are exchanged for an
//   OAuth 2.0 access token (POST /v1/oauth2/token, grant_type=client_credentials, HTTP Basic). Sandbox and live
//   apps have separate credentials (api-m.sandbox.paypal.com / api-m.paypal.com). Webhooks are verified with
//   POST /v1/notifications/verify-webhook-signature, which needs the webhook ID.
// PayUnit — https://developer.payunit.net/rest-api/initialize-payment : base URL https://gateway.payunit.net,
//   headers Authorization: Basic base64(api_user:api_password), x-api-key: application token, mode: test|live.
//   Endpoints: POST /api/gateway/initialize (currency XAF), GET /api/gateway/paymentstatus/{transaction_id}.
// iZiChange — merchant dashboard « Paramètres API » : API key + secret key (shown once, signs requests with
//   HMAC-SHA256) and the IPN secret used to verify instant payment notifications. Sandbox
//   https://sandbox-pay.izichange.com, live https://pay.izichange.com.
// TronGrid (USDT TRC20 deposits) — https://developers.tron.network/reference-link/api-key : API key sent as the
//   TRON-PRO-API-KEY header; TRC-20 history via GET /v1/accounts/{address}/transactions/trc20 (USDT contract
//   TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t).
//
// Twelve Data (market data, not a PSP) — https://twelvedata.com/docs : REST /quote and /time_series with the
//   `apikey` parameter, 1 credit per symbol. The free Basic plan (8 credits/min) is for evaluation only and is
//   not licensed for commercial use; the refresh period must fit the plan's credits per minute.
//
// `secret: true` values are never shown again once saved (only their last 4 characters); other values are
// configuration and are displayed in full.

export const PSP_VAULTS = [
  {
    id: "paypal",
    label: "PayPal REST (Checkout, cartes)",
    docs: "https://developer.paypal.com/api/rest/",
    covers: ["paypal_checkout", "paypal"],
    fields: [
      { key: "environment", label: "Environnement", type: "select", options: ["sandbox", "live"], secret: false, required: true },
      { key: "client_id", label: "Client ID", secret: false, required: true, placeholder: "AX…", max: 200 },
      { key: "client_secret", label: "Client secret", secret: true, required: true, placeholder: "EL…", max: 200 },
      {
        key: "webhook_id",
        label: "Webhook ID",
        secret: false,
        required: false,
        placeholder: "0NH55953DH663215D",
        max: 50,
        hint: "Developer Dashboard › votre app › Webhooks. Sert à vérifier la signature des notifications.",
      },
    ],
  },
  {
    id: "payunit",
    label: "PayUnit (Mobile Money, cartes)",
    docs: "https://developer.payunit.net/rest-api/initialize-payment",
    covers: ["payunit"],
    fields: [
      { key: "mode", label: "Mode", type: "select", options: ["test", "live"], secret: false, required: true },
      { key: "api_user", label: "API user", secret: true, required: true, max: 200 },
      { key: "api_password", label: "API password", secret: true, required: true, max: 200 },
      {
        key: "api_key",
        label: "Application token (x-api-key)",
        secret: true,
        required: true,
        placeholder: "live_… / test_…",
        max: 300,
      },
    ],
  },
  {
    id: "korapay",
    label: "Korapay (cartes, virement, Mobile Money)",
    docs: "https://developers.korapay.com/docs/checkout-redirect",
    covers: ["korapay"],
    fields: [
      {
        key: "secret_key",
        label: "Clé secrète (sk_live_… ou sk_test_…)",
        secret: true,
        required: true,
        placeholder: "sk_live_…",
        max: 200,
        hint: "Dashboard Korapay › Settings › API Configuration. Sert aussi à vérifier la signature des webhooks.",
      },
      {
        key: "currency",
        label: "Devise d'encaissement",
        type: "select",
        options: ["USD", "NGN", "KES", "GHS", "ZAR", "XAF", "XOF", "EGP"],
        secret: false,
        required: true,
        hint: "Le client voit le montant converti ; son compte est crédité en USD.",
      },
      {
        key: "fx_rate",
        label: "Taux : unités de la devise pour 1 USD (NGN, KES, GHS, EGP)",
        secret: false,
        required: false,
        placeholder: "1550",
        max: 20,
        hint: "Inutile pour USD, XAF, XOF et ZAR (taux de marché en direct).",
      },
    ],
  },
  {
    id: "cpay",
    label: "CPAY (crypto : USDT, USDC, BTC, ETH)",
    docs: "https://docs.cpay.world/for-developers/api/using-api-for-checkout/",
    covers: ["cpay"],
    fields: [
      { key: "public_key", label: "Public key", secret: false, required: true, max: 200, hint: "app.cpay.world › Settings › API keys." },
      { key: "private_key", label: "Private key", secret: true, required: true, max: 300 },
      {
        key: "currencies",
        label: "Cryptos acceptées (symboles séparés par des virgules)",
        secret: false,
        required: false,
        placeholder: "USDT,USDC,BTC,ETH",
        max: 120,
        hint: "Chaque symbole couvre tous ses réseaux actifs sur le compte CPAY (USDT : TRC20, ERC20, BEP20…).",
      },
      {
        key: "checkout_base",
        label: "Domaine de la page de paiement (optionnel)",
        secret: false,
        required: false,
        placeholder: "https://app.cpay.world",
        max: 120,
        hint: "À changer seulement si CPAY vous attribue un domaine de checkout dédié.",
      },
    ],
  },
  {
    id: "zota",
    label: "Zota (cartes, méthodes locales)",
    docs: "https://doc.zota.com/deposit/1.0/",
    covers: ["zota"],
    fields: [
      { key: "environment", label: "Environnement", type: "select", options: ["sandbox", "live"], secret: false, required: true },
      { key: "merchant_id", label: "Merchant ID", secret: false, required: true, max: 80 },
      { key: "merchant_secret_key", label: "Merchant secret key", secret: true, required: true, max: 200, hint: "Signe les requêtes et les callbacks (SHA-256)." },
      { key: "endpoint_id", label: "Endpoint ID (dépôts)", secret: false, required: true, placeholder: "1050", max: 20, hint: "Un endpoint par devise, communiqué par Zota." },
      { key: "currency", label: "Devise de l'endpoint", type: "select", options: ["USD", "EUR", "GBP", "ZAR", "MXN", "JPY", "CAD"], secret: false, required: true },
      { key: "fx_rate", label: "Taux manuel (unités pour 1 USD, optionnel)", secret: false, required: false, max: 20 },
    ],
  },
  {
    id: "izichange",
    label: "iZiChange (USDT)",
    docs: "https://pay.izichange.com",
    covers: ["izichange_usdt"],
    fields: [
      { key: "environment", label: "Environnement", type: "select", options: ["sandbox", "live"], secret: false, required: true },
      { key: "api_key", label: "Clé API", secret: true, required: true, max: 300 },
      {
        key: "secret_key",
        label: "Clé secrète (signature HMAC-SHA256)",
        secret: true,
        required: true,
        max: 300,
        hint: "Affichée une seule fois par iZiChange à la création de la clé.",
      },
      { key: "ipn_secret", label: "Secret IPN", secret: true, required: false, max: 300, hint: "Paramètres API › Paramétrage IPN." },
    ],
  },
  {
    id: "trongrid",
    label: "TronGrid (vérification USDT TRC20)",
    docs: "https://developers.tron.network/reference-link/api-key",
    covers: ["usdt_trc20", "izichange_usdt"],
    fields: [
      {
        key: "api_key",
        label: "TronGrid API key (TRON-PRO-API-KEY)",
        secret: true,
        required: true,
        placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
        max: 100,
      },
    ],
  },
];

// OANDA v20 — https://developer.oanda.com/rest-live-v20/introduction/ : free practice (demo) account or live
//   account, personal access token from the Account Management Portal (« Manage API Access »). Pricing:
//   GET /v3/accounts/{id}/pricing; candles: GET /v3/instruments/{instrument}/candles. Real-time bid/ask for
//   FX, metals, indices and energies. Use is subject to OANDA's API licence (check it covers your use).
PSP_VAULTS.push({
  id: "oanda",
  label: "OANDA v20 (temps réel : FX, métaux, indices, énergies)",
  docs: "https://developer.oanda.com/rest-live-v20/introduction/",
  covers: [],
  fields: [
    { key: "environment", label: "Environnement", type: "select", options: ["practice", "live"], secret: false, required: true },
    { key: "api_token", label: "Jeton d'accès personnel", secret: true, required: true, max: 200 },
    {
      key: "account_id",
      label: "Identifiant de compte (optionnel)",
      secret: false,
      required: false,
      max: 40,
      placeholder: "101-004-1234567-001",
      hint: "Détecté automatiquement si vide.",
    },
  ],
});

// Capital.com Open API — https://open-api.capital.com : free with a Capital.com account (demo is enough).
//   Settings > API integrations: generate an API key with a custom password; 2FA must be on. Real-time
//   indices and energies (otherwise delayed). Use is subject to Capital.com's API terms.
PSP_VAULTS.push({
  id: "capitalcom",
  label: "Capital.com (temps réel : indices, énergies)",
  docs: "https://open-api.capital.com",
  covers: [],
  fields: [
    { key: "environment", label: "Environnement", type: "select", options: ["demo", "live"], secret: false, required: true },
    { key: "api_key", label: "Clé API", secret: true, required: true, max: 200 },
    { key: "identifier", label: "Identifiant (e-mail du compte Capital.com)", secret: false, required: true, max: 160 },
    { key: "password", label: "Mot de passe personnalisé de la clé API", secret: true, required: true, max: 200 },
    {
      key: "symbol_map",
      label: "Correspondance des marchés (JSON, optionnel)",
      secret: false,
      required: false,
      max: 2000,
      placeholder: '{"US500.c":"US500"}',
      hint: "Uniquement si un marché est introuvable lors du test.",
    },
  ],
});

// Live market feed for FX, metals, indices and energies (crypto comes from Binance public data, no key).
PSP_VAULTS.push({
  id: "twelvedata",
  label: "Twelve Data (cotations FX, métaux, indices, énergies)",
  docs: "https://twelvedata.com/docs",
  covers: [],
  fields: [
    { key: "api_key", label: "API key", secret: true, required: true, max: 100 },
    {
      key: "refresh_seconds",
      label: "Rafraîchissement (secondes)",
      type: "select",
      options: ["5", "10", "15", "20", "30", "60"],
      secret: false,
      required: false,
      hint: "16 instruments par rafraîchissement : 20 s ≈ 48 crédits/min (plan Grow 55), 5 s ≈ 192 crédits/min (plan Pro).",
    },
    {
      key: "symbol_map",
      label: "Correspondance des symboles (JSON, optionnel)",
      secret: false,
      required: false,
      max: 1000,
      placeholder: '{"XNGUSD": "NG/USD"}',
      hint: "Remplace le ticker Twelve Data d'un instrument du desk.",
    },
  ],
});

export const getVault = (id) => PSP_VAULTS.find((vault) => vault.id === id);
