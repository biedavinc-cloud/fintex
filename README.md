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

Le Worker s'appelle `fintex` (`wrangler.jsonc`). Avec l'intégration Git de Cloudflare (Workers Builds) :

- Build command : `npm run build`
- Deploy command : `npx wrangler deploy`
- Branche de production : `main`

Ou manuellement : `npm run deploy`.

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
- `src/lib/market.js` : flux de prix du desk, déterministe dans le temps — le serveur calcule lui-même chaque prix
  d'exécution. `src/lib/risk-sweep.server.js` : stop-loss, take-profit et ordres en attente exécutés chaque minute.
- `src/lib/psp-catalog.js`, `vault.server.js`, `psp-vault-fns.js` : coffres-forts PSP (PayPal, PayUnit, iZiChange,
  TronGrid), chiffrés AES-256-GCM, réservés aux super administrateurs, journalisés dans `audit_log`.
- `db/schema.sql` : schéma Postgres.
