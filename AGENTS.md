# AGENTS.md

Fintex Capital: TanStack Start (React 19, plain JavaScript — no TypeScript) on Cloudflare Workers, Neon Postgres,
Cloudflare R2. Read `README.md` first for setup, bindings and deployment.

## Conventions

- JavaScript/JSX only. `src/routeTree.gen.ts` is generated on every dev/build run: never edit or commit it.
- Pages: `src/routes/_site/*` (public, SSR) and `src/routes/_authed/*` (signed in, `ssr: false` via `_authed.jsx`).
  Auth pages (`login`, `register`, `forgot-password`, `reset-password`) stay outside any layout with app chrome.
- Data goes through server functions in `src/lib/*-fns.js`. Server-only code lives in `*.server.js` files, which are
  never bundled for the browser; never import them from a component.
- UI copy is in French. Format dates and numbers with an explicit locale and time zone; read `window` or storage only
  in effects and handlers so server and client markup match.
- Run `npm run lint` and `npm run build` before finishing a change.

## Server security

- Every server function and server route is a public HTTP endpoint. Add `.middleware([requireUser])` (or
  `requireAdmin`) from `src/lib/auth-middleware.js`, validate input with zod (`.max()` on strings and arrays,
  `z.enum` for choices) and check ownership or staff role before reading or changing records.
- `context.getDb()` acts as the visitor (rules in `ENTITY_RULES`, `src/lib/entities.server.js`).
  `context.getDb().asServiceRole` bypasses them: only after the checks above. With the service role, pass
  `created_by_id` when creating a record that belongs to a client.
- Never trust a price, balance, status or user id sent by the browser. Prices come from `src/lib/market.js` on the
  server; balances change only through `increment()`; state transitions use `update(id, patch, { where })`.
- The browser reaches entities directly only through `src/lib/entity-rpc.js`, which whitelists operations and fields.
- Back-office actions call `assertAdmin(context, roles)` (`src/lib/admin-fns.js`); the PSP vault requires a fresh
  `super_admin` check. Sensitive actions are written to `audit_log` with `audit()`.
- Secrets are Worker secrets read in server code with `getEnv()` / `requireEnv()` from `src/lib/env.server.js`.
  Anything under `import.meta.env.VITE_*` ships to the browser: never put a secret there.
- Never log or return request headers, session tokens or decrypted vault values.

## Database

- Schema in `db/schema.sql` (idempotent; apply with `npm run db:migrate`). Business entities live in `records`
  (`entity`, `created_by_id`, `data jsonb`); users in `app_users`; sessions, one-time codes, vault and audit in their
  own tables. Add a new entity by declaring its rule in `ENTITY_RULES`.
