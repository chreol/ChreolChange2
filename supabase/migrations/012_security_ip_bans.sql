-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Journalisation IP & Auto-Ban (Service Role only)
-- ============================================================================

create table if not exists public.blocked_ips (
  ip text primary key,
  reason text not null,
  auto_banned boolean not null default true,
  banned_until timestamptz, -- NULL = ban permanent
  created_at timestamptz not null default now()
);

create table if not exists public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  ip text not null,
  action text not null,
  email text,
  phone text,
  user_agent text,
  is_suspicious boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_security_audit_ip_time
  on public.security_audit_logs (ip, created_at desc);

-- RLS activée sans aucune politique anon/authenticated :
-- Seules les Edge Functions / scripts avec SERVICE_ROLE_KEY peuvent lire/écrire.
alter table public.blocked_ips enable row level security;
alter table public.security_audit_logs enable row level security;

notify pgrst, 'reload schema';
