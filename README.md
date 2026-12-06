# Fintex Capital

Plateforme de courtage multi-actifs (CFD) : site public, espace client (onboarding KYC, dépôts/retraits, terminal de
trading, historique) et back-office (clients, KYC, paiements, trades, support, équipe, coffres-forts PSP).

**Stack** : [TanStack Start](https://tanstack.com/start) (React 19, JavaScript) rendu sur **Cloudflare Workers**,
base **Neon Postgres**, documents KYC sur **Cloudflare R2**, moteur de risque en **Cron Trigger**.

## Démarrer en local

```bash
npm ci
cp .dev.vars.example .dev.vars   # puis renseignez DATABASE_URL et VAULT_KEY
npm run db:migrate               # applique db/schema.sql (idempotent), lit DATABASE_URL dans l'environnement
npm run dev                      # http://localhost:5173 — le serveur tourne dans workerd, comme en production
```

## Déploiement (Workers & Pages)

Le build (`npm run build`) produit une sortie déployable des deux façons :

**Projet Pages** (ex. `fintex.pages.dev`) — Settings › Builds :
- Build command : `npm run build` · Build output directory : `dist/client` (`dist` fonctionne aussi)
- Settings › Runtime : Compatibility flags `nodejs_compat`, compatibility date `2026-09-01` ou plus récente
- Settings › Variables and Secrets : `DATABASE_URL`, `VAULT_KEY` (secrets)
- Settings › Bindings : R2 bucket `fintex-files` sous le nom `FILES`
- Pages n'a pas de Cron Trigger : le moteur de risque s'exécute alors au fil du trafic (au plus une fois par minute)

**Worker** (`wrangler.jsonc`, nom `fintex`) — toutes les liaisons et le cron sont lus depuis le fichier :
- Build command : `npm run build` · Deploy command : `npx wrangler deploy`
- Secrets : `DATABASE_URL`, `VAULT_KEY`

## Flux de marché

- Crypto (BTC, ETH, SOL, XRP) : données publiques Binance, sans clé, rafraîchies toutes les 3 s.
- Forex, métaux, indices, énergies : Twelve Data. Renseignez la clé dans **Back-office › Coffres-forts PSP ›
  Twelve Data** (super admin). Le plan gratuit n'autorise pas l'usage commercial : prenez un plan payant (Grow pour
  FX, métaux et matières premières ; Grow ou plus pour les indices US) et réglez le rafraîchissement selon vos
  crédits/minute.
- Les cotations sont mises en cache dans Neon (`market_quotes`) : la consommation ne dépend pas du nombre de
  visiteurs. Un ordre au marché est refusé si le marché est fermé ou si la cotation n'est pas fraîche ; aucun prix
  simulé n'est jamais utilisé.

### Bindings et secrets

| Nom | Type | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | secret | Chaîne de connexion Neon (pooler) |
| `VAULT_KEY` | secret | Clé AES-256 en base64 (32 octets) qui chiffre les coffres-forts PSP. `openssl rand -base64 32`. **Ne jamais la changer** une fois des identifiants enregistrés |
| `FILES` | R2 | Bucket `fintex-files` (documents KYC privés) |
| `MAIL_FROM` | var | Adresse d'expédition (domaine vérifié). Vide = pas d'e-mails |
| `EMAIL` | send_email (optionnel) | Cloudflare Email Service, à décommenter dans `wrangler.jsonc` une fois le domaine onboardé |
| `RESEND_API_KEY` | secret (optionnel) | Alternative à Cloudflare Email Service |
| `APP_URL` | var (optionnel) | URL publique utilisée dans les liens envoyés par e-mail |

```bash
npx wrangler secret put DATABASE_URL
npx wrangler secret put VAULT_KEY
```

Sans fournisseur d'e-mail, l'inscription ne demande pas de code de vérification, la réinitialisation de mot de passe
renvoie vers le support, et les invitations d'équipe produisent un lien à transmettre.

### Premier super administrateur

Créez votre compte via `/register`, puis dans la console SQL Neon :

```sql
update app_users set role = 'admin', staff_role = 'super_admin' where email = 'vous@domaine.com';
```

Les autres membres sont ensuite invités depuis **Back-office › Équipe & rôles**.

## Architecture

- `src/routes/_site/*` : pages publiques (rendu serveur). `src/routes/_authed/*` : espace connecté, protégé par
  `src/components/auth/AuthGate.jsx`. `src/routes/api/files.$.js` : upload / lecture des documents KYC (R2).
- `src/lib/*-fns.js` : fonctions serveur (`createServerFn`) appelées par les pages. Chacune est un endpoint public :
  authentification (`requireUser`), validation zod et contrôle de propriété ou de rôle sont faits dans la fonction.
- `src/lib/entities.server.js` : magasin de données sur Neon (table `records`) avec règles d'accès par entité ;
  `.asServiceRole` réservé au code serveur de confiance. `increment()` et `update(..., { where })` rendent les
  mouvements de solde et les changements d'état atomiques.
- `src/lib/auth-fns.js`, `auth.server.js` : comptes e-mail/mot de passe (PBKDF2), sessions en cookie HttpOnly
  révocables, limitation des tentatives.
- `src/lib/market-data.server.js` : flux de marché (Binance, Twelve Data), cache, bougies ; `src/lib/market.js` :
  bid/ask du desk et règles SL/TP. `src/lib/risk-sweep.server.js` : stop-loss, take-profit et ordres en attente.
- `public/manifest.webmanifest`, `public/sw.js`, `src/components/pwa/PwaManager.jsx` : application installable
  (PWA) — icônes, hors ligne, invitation à l'installation, mises à jour.
- `src/lib/psp-catalog.js`, `vault.server.js`, `psp-vault-fns.js` : coffres-forts PSP (PayPal, PayUnit, iZiChange,
  TronGrid), chiffrés AES-256-GCM, réservés aux super administrateurs, journalisés dans `audit_log`.
- `db/schema.sql` : schéma Postgres.
