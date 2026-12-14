-- Fintex Capital · schéma Postgres (Neon). Idempotent : peut être rejoué sans perte.

create table if not exists app_users (
  id             text primary key default gen_random_uuid()::text,
  email          text not null unique,
  password_hash  text,
  full_name      text,
  role           text not null default 'user' check (role in ('admin', 'user')),
  staff_role     text check (staff_role in ('super_admin', 'admin', 'finance', 'compliance', 'support')),
  email_verified boolean not null default false,
  disabled       boolean not null default false,
  data           jsonb not null default '{}'::jsonb,
  last_login_at  timestamptz,
  created_date   timestamptz not null default now(),
  updated_date   timestamptz not null default now()
);
create index if not exists app_users_role_idx on app_users (role);

create table if not exists sessions (
  token_hash  text primary key,
  user_id     text not null references app_users (id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  ip          text,
  user_agent  text
);
create index if not exists sessions_user_idx on sessions (user_id);
-- Second factor checked in this session (back-office staff): until then the staff member has no admin rights.
alter table sessions add column if not exists mfa_at timestamptz;
create index if not exists sessions_expiry_idx on sessions (expires_at);

-- Codes à usage unique : vérification d'e-mail, réinitialisation, invitation.
create table if not exists auth_codes (
  id          text primary key default gen_random_uuid()::text,
  user_id     text not null references app_users (id) on delete cascade,
  purpose     text not null check (purpose in ('verify_email', 'reset_password', 'invite', 'magic_login')),
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists auth_codes_user_idx on auth_codes (user_id, purpose);

create table if not exists login_attempts (
  id          bigserial primary key,
  key         text not null,
  created_at  timestamptz not null default now()
);
create index if not exists login_attempts_key_idx on login_attempts (key, created_at);

-- Magasin de documents métier (profils, comptes, positions, paiements…).
create table if not exists records (
  id             text primary key default gen_random_uuid()::text,
  entity         text not null,
  created_by_id  text,
  created_by     text,
  data           jsonb not null default '{}'::jsonb,
  created_date   timestamptz not null default now(),
  updated_date   timestamptz not null default now()
);
create index if not exists records_entity_owner_idx on records (entity, created_by_id, created_date desc);
create index if not exists records_entity_date_idx on records (entity, created_date desc);
create index if not exists records_data_idx on records using gin (data jsonb_path_ops);
create unique index if not exists records_blog_slug_uidx on records ((data->>'slug')) where entity = 'BlogPost';

-- Coffre-fort PSP : secrets chiffrés AES-256-GCM côté Worker (clé VAULT_KEY), jamais renvoyés en clair.
create table if not exists vault_secrets (
  provider    text not null,
  field       text not null,
  ciphertext  text not null,
  iv          text not null,
  hint        text,
  updated_by  text,
  updated_at  timestamptz not null default now(),
  primary key (provider, field)
);

create table if not exists audit_log (
  id          bigserial primary key,
  actor_id    text,
  actor_email text,
  action      text not null,
  target      text,
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_log_created_idx on audit_log (created_at desc);

-- Flux de marché : dernière cotation par instrument (Binance pour la crypto, Twelve Data pour le reste).
create table if not exists market_quotes (
  symbol       text primary key,
  mid          numeric not null,
  bid          numeric,
  ask          numeric,
  change_pct   numeric,
  market_open  boolean not null default true,
  quote_time   timestamptz not null,
  source       text not null,
  fetched_at   timestamptz not null default now()
);

-- Verrou léger « un seul rafraîchissement à la fois » par source.
create table if not exists market_feed_state (
  source        text primary key,
  last_attempt  timestamptz not null default now(),
  last_error    text
);

create table if not exists market_candles (
  symbol      text not null,
  timeframe   text not null,
  candles     jsonb not null,
  fetched_at  timestamptz not null default now(),
  primary key (symbol, timeframe)
);

-- Un seul profil et un seul compte de trading par client (évite les doublons en cas de requêtes simultanées).
create unique index if not exists records_one_profile_uidx on records (created_by_id) where entity = 'ClientProfile';
-- Un compte réel et au plus un compte démo par client.
create unique index if not exists records_one_account_per_type_uidx on records (created_by_id, (coalesce(data->>'account_type', 'real'))) where entity = 'TradingAccount';
drop index if exists records_one_account_uidx;

-- Garde-fou base de données : au moins deux super administrateurs actifs doivent toujours rester.
-- Toute rétrogradation, désactivation ou suppression qui ferait passer leur nombre sous 2 est refusée,
-- quel que soit le chemin (application, console SQL). Le verrou consultatif sérialise les changements
-- simultanés pour que deux retraits concurrents ne puissent pas passer ensemble.
create or replace function protect_last_super_admins() returns trigger
language plpgsql as $fn$
declare
  was_active boolean := old.role = 'admin' and old.staff_role = 'super_admin' and not old.disabled;
  still_active boolean := tg_op = 'UPDATE' and new.role = 'admin' and new.staff_role = 'super_admin' and not new.disabled;
  remaining int;
begin
  if was_active and not still_active then
    perform pg_advisory_xact_lock(hashtext('fintex_super_admins'));
    select count(*) into remaining from app_users
      where role = 'admin' and staff_role = 'super_admin' and not disabled and id <> old.id;
    if remaining < 2 then
      raise exception 'Au moins deux super administrateurs doivent rester actifs.' using errcode = 'P0001';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$fn$;

drop trigger if exists protect_last_super_admins on app_users;
create trigger protect_last_super_admins before update or delete on app_users
  for each row execute function protect_last_super_admins();

-- Dépôt ponctuel d'un identifiant par l'exploitant (console SQL) : le Worker le chiffre avec VAULT_KEY dans
-- vault_secrets à la lecture suivante, puis supprime la ligne en clair.
create table if not exists vault_import (
  provider    text not null,
  field       text not null,
  value       text not null,
  created_at  timestamptz not null default now(),
  primary key (provider, field)
);


-- Connecteurs CRM : file d'envoi des événements (signés, rejoués avec délai croissant) et journal des appels
-- entrants de l'API CRM. Chaque ligne est une trace d'audit.
create table if not exists crm_outbox (
  id              bigserial primary key,
  connection_id   text not null,
  event           text not null,
  event_id        text not null,
  payload         jsonb not null,
  status          text not null default 'pending',
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_status     text,
  last_error      text,
  created_at      timestamptz not null default now(),
  delivered_at    timestamptz
);
create unique index if not exists crm_outbox_event_uidx on crm_outbox (connection_id, event_id);
create index if not exists crm_outbox_due_idx on crm_outbox (status, next_attempt_at);
create index if not exists crm_outbox_conn_idx on crm_outbox (connection_id, created_at desc);

create table if not exists crm_api_log (
  id              bigserial primary key,
  connection_id   text,
  agent           text,
  method          text not null,
  path            text not null,
  status          int not null,
  action          text,
  target          text,
  ip              text,
  error           text,
  idempotency_key text,
  response        jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists crm_api_log_conn_idx on crm_api_log (connection_id, created_at desc);
create unique index if not exists crm_api_log_idem_uidx on crm_api_log (connection_id, idempotency_key) where idempotency_key is not null;

-- Connexion par lien magique (e-mail) : nouvel usage des codes.
alter table auth_codes drop constraint if exists auth_codes_purpose_check;
alter table auth_codes add constraint auth_codes_purpose_check check (purpose in ('verify_email', 'reset_password', 'invite', 'magic_login'));

-- Notifications lues par destinataire (data->>'user_id').
create index if not exists records_notification_user_idx on records ((data->>'user_id'), created_date desc) where entity = 'Notification';

-- ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Programme partenaires (IB, affiliés, Master IB / Sub-IB) : commissions CPA par trader qualifié.
-- Le moteur (src/lib/partners.server.js) écrit seul dans ces tables, à partir des événements serveur confirmés
-- (KYC validé, dépôt crédité, position réelle ouverte). Le grand livre et le journal sont en ajout seul.

create table if not exists partners (
  id                 text primary key default gen_random_uuid()::text,
  user_id            text not null unique references app_users (id) on delete cascade,
  code               text not null unique check (code ~ '^[A-Z0-9]{5,16}$'),
  kind               text not null default 'ib' check (kind in ('ib', 'affiliate')),
  status             text not null default 'pending' check (status in ('pending', 'active', 'suspended', 'rejected')),
  parent_id          text references partners (id),
  can_recruit        boolean not null default false,
  master_share_pct   numeric not null default 0 check (master_share_pct >= 0 and master_share_pct <= 100),
  eligible           boolean not null default true,
  eligibility_note   text,
  application        jsonb not null default '{}'::jsonb,
  beneficiary        jsonb,
  beneficiary_status text not null default 'none' check (beneficiary_status in ('none', 'pending', 'verified', 'rejected')),
  clicks             bigint not null default 0,
  level              text,
  approved_by        text,
  approved_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists partners_parent_idx on partners (parent_id);
create index if not exists partners_status_idx on partners (status, created_at desc);

-- Une seule attribution par client, pour toujours (clé primaire) : pas de double attribution ni de double CPA.
create table if not exists partner_referrals (
  client_id        text primary key references app_users (id) on delete cascade,
  partner_id       text not null references partners (id) on delete cascade,
  master_id        text references partners (id),
  source           text not null check (source in ('link', 'code')),
  signup_ip        text,
  status           text not null default 'attributed' check (status in ('attributed', 'review', 'qualified', 'rejected', 'reversed')),
  checks           jsonb not null default '{}'::jsonb,
  flags            jsonb not null default '[]'::jsonb,
  qualification_id text unique,
  qualified_at     timestamptz,
  qualified_month  date,
  review_note      text,
  reviewed_by      text,
  evaluated_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists partner_referrals_partner_idx on partner_referrals (partner_id, status, qualified_month);
create index if not exists partner_referrals_due_idx on partner_referrals (status, evaluated_at);

-- Un relevé par partenaire et par mois civil (UTC). Ouvert pendant le mois, figé à la clôture.
create table if not exists partner_months (
  partner_id    text not null references partners (id) on delete cascade,
  month         date not null,
  qualified     int not null default 0,
  level         text,
  peak_level    text,
  rate          numeric not null default 0,
  gross         numeric not null default 0,
  master_share  numeric not null default 0,
  override      numeric not null default 0,
  net           numeric not null default 0,
  status        text not null default 'open' check (status in ('open', 'closed', 'validated')),
  statement     jsonb,
  closed_at     timestamptz,
  validated_at  timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (partner_id, month)
);
create index if not exists partner_months_status_idx on partner_months (status, month);

-- Grand livre des commissions. Solde d'un compartiment = somme de ses lignes. entry_key rend chaque écriture
-- idempotente (une clôture, une validation ou un retrait ne peut être passé deux fois).
create table if not exists partner_ledger (
  id           bigserial primary key,
  partner_id   text not null references partners (id) on delete cascade,
  entry_key    text not null unique,
  bucket       text not null check (bucket in ('pending', 'available', 'processing', 'paid')),
  amount       numeric not null,
  kind         text not null,
  month        date,
  ref          text,
  note         text,
  actor_id     text,
  actor_email  text,
  created_at   timestamptz not null default now()
);
create index if not exists partner_ledger_partner_idx on partner_ledger (partner_id, created_at desc);

-- Journal d'audit du programme (attributions, qualifications, niveaux, revues, décisions).
create table if not exists partner_events (
  id           bigserial primary key,
  partner_id   text references partners (id) on delete cascade,
  client_id    text,
  kind         text not null,
  actor_id     text,
  actor_email  text,
  data         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists partner_events_partner_idx on partner_events (partner_id, created_at desc);
create index if not exists partner_events_created_idx on partner_events (created_at desc);

create table if not exists partner_withdrawals (
  id           text primary key default gen_random_uuid()::text,
  partner_id   text not null references partners (id) on delete cascade,
  amount       numeric not null check (amount > 0),
  status       text not null default 'pending' check (status in ('pending', 'under_review', 'approved', 'processing', 'paid', 'rejected')),
  beneficiary  jsonb not null,
  reference    text,
  note         text,
  decided_by   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists partner_withdrawals_partner_idx on partner_withdrawals (partner_id, created_at desc);
create index if not exists partner_withdrawals_status_idx on partner_withdrawals (status, created_at);

-- Ajustements (corrections, annulations de commissions frauduleuses) : demandés puis approuvés par une autre
-- personne, et seulement alors écrits au grand livre.
create table if not exists partner_adjustments (
  id            text primary key default gen_random_uuid()::text,
  partner_id    text not null references partners (id) on delete cascade,
  amount        numeric not null check (amount <> 0),
  bucket        text not null check (bucket in ('pending', 'available')),
  reason        text not null,
  reference     text not null,
  client_id     text,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by  text not null,
  requested_email text,
  decided_by    text,
  decided_email text,
  decided_at    timestamptz,
  decision_note text,
  created_at    timestamptz not null default now()
);
create index if not exists partner_adjustments_status_idx on partner_adjustments (status, created_at desc);

-- Barème et règles de qualification : chaque version est proposée, puis approuvée par un autre super admin
-- avant de devenir active.
create table if not exists partner_config (
  id            bigserial primary key,
  config        jsonb not null,
  status        text not null default 'pending' check (status in ('pending', 'active', 'superseded', 'rejected')),
  note          text,
  proposed_by   text not null,
  proposed_email text,
  decided_by    text,
  decided_email text,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists partner_config_one_active_uidx on partner_config (status) where status = 'active';

-- Écritures financières et journal immuables : aucune modification, aucune suppression (une correction passe
-- par une nouvelle écriture). Seule une purge explicite (set_config('fintex.purge','on') dans la même
-- transaction) peut retirer des données de test.
create or replace function partner_append_only() returns trigger
language plpgsql as $fn$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('fintex.purge', true), '') = 'on' then
    return old;
  end if;
  raise exception 'Écriture financière immuable : passez une écriture corrective.' using errcode = 'P0001';
end
$fn$;

drop trigger if exists partner_ledger_append_only on partner_ledger;
create trigger partner_ledger_append_only before update or delete on partner_ledger
  for each row execute function partner_append_only();
drop trigger if exists partner_events_append_only on partner_events;
create trigger partner_events_append_only before update or delete on partner_events
  for each row execute function partner_append_only();

-- Pièces KYB des partenaires (sociétés) : stockées en privé sur R2 (kyc/<userId>/…), revues par la conformité.
create table if not exists partner_documents (
  id           text primary key default gen_random_uuid()::text,
  partner_id   text not null references partners (id) on delete cascade,
  doc_type     text not null check (doc_type in ('incorporation', 'company_address', 'registry', 'ubo_id', 'license', 'other')),
  file_uri     text not null,
  file_name    text not null,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note         text,
  reviewed_by  text,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists partner_documents_partner_idx on partner_documents (partner_id, doc_type, created_at desc);
