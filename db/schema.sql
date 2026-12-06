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
create index if not exists sessions_expiry_idx on sessions (expires_at);

-- Codes à usage unique : vérification d'e-mail, réinitialisation, invitation.
create table if not exists auth_codes (
  id          text primary key default gen_random_uuid()::text,
  user_id     text not null references app_users (id) on delete cascade,
  purpose     text not null check (purpose in ('verify_email', 'reset_password', 'invite')),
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
