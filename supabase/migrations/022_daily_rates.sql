-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Taux du jour (envoi / retrait)
-- À appliquer en production uniquement après validation. Ne pas exécuter ici.
-- ============================================================================

create table if not exists public.daily_rates (
  id text primary key default 'current' check (id = 'current'),
  send_rate_fcfa numeric(12, 4) not null default 650 check (send_rate_fcfa > 0),
  withdrawal_rate_fcfa numeric(12, 4) not null default 660 check (withdrawal_rate_fcfa > 0),
  updated_at timestamptz not null default now()
);

insert into public.daily_rates (id, send_rate_fcfa, withdrawal_rate_fcfa)
values ('current', 650, 660)
on conflict (id) do nothing;

alter table public.daily_rates enable row level security;

drop policy if exists "daily_rates_select" on public.daily_rates;
create policy "daily_rates_select"
  on public.daily_rates
  for select
  to anon, authenticated
  using (true);

drop policy if exists "daily_rates_insert" on public.daily_rates;
create policy "daily_rates_insert"
  on public.daily_rates
  for insert
  to anon, authenticated
  with check (id = 'current');

drop policy if exists "daily_rates_update" on public.daily_rates;
create policy "daily_rates_update"
  on public.daily_rates
  for update
  to anon, authenticated
  using (id = 'current')
  with check (id = 'current');

notify pgrst, 'reload schema';
