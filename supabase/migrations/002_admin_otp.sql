-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Protection Admin par OTP (Email + Telegram)
-- ============================================================================

create table if not exists public.admin_otps (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_otps_expires on public.admin_otps (expires_at desc);

create table if not exists public.admin_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_sessions_token on public.admin_sessions (token_hash);

-- RLS activée sans aucune politique anon/authenticated :
-- Seule l'Edge Function (service_role) peut lire/écrire ces tables.
alter table public.admin_otps enable row level security;
alter table public.admin_sessions enable row level security;
