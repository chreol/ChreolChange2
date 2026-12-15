-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Persistance Cachet & Signature dans Supabase
-- ============================================================================

create table if not exists public.admin_assets (
  key text primary key check (key in ('cachet', 'signature')),
  data_url text not null,
  updated_at timestamptz not null default now()
);

alter table public.admin_assets enable row level security;

drop policy if exists "admin_assets_select" on public.admin_assets;
create policy "admin_assets_select"
  on public.admin_assets
  for select
  to anon, authenticated
  using (true);

drop policy if exists "admin_assets_insert" on public.admin_assets;
create policy "admin_assets_insert"
  on public.admin_assets
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "admin_assets_update" on public.admin_assets;
create policy "admin_assets_update"
  on public.admin_assets
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "admin_assets_delete" on public.admin_assets;
create policy "admin_assets_delete"
  on public.admin_assets
  for delete
  to anon, authenticated
  using (true);
