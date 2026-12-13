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
