-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Messages internes / Support Client
-- ============================================================================

create table if not exists public.client_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.client_profiles(id) on delete set null,
  member_number bigint,
  sender_name text not null,
  sender_phone text not null,
  sender_email text,
  subject text not null,
  message text not null,
  status text not null default 'NOUVEAU' check (status in ('NOUVEAU', 'LU', 'TRAITE')),
  created_at timestamptz not null default now()
);

create index if not exists idx_client_messages_created on public.client_messages (created_at desc);

alter table public.client_messages enable row level security;

drop policy if exists "client_messages_select" on public.client_messages;
create policy "client_messages_select" on public.client_messages for select to anon, authenticated using (true);

drop policy if exists "client_messages_insert" on public.client_messages;
create policy "client_messages_insert" on public.client_messages for insert to anon, authenticated with check (true);

drop policy if exists "client_messages_update" on public.client_messages;
create policy "client_messages_update" on public.client_messages for update to anon, authenticated using (true) with check (true);

notify pgrst, 'reload schema';
