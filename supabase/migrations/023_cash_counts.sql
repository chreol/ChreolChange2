-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Décompte des caisses et déductions de factures
-- À appliquer en production uniquement après validation.
-- ============================================================================

create table if not exists public.cash_counts (
  day_key text primary key,
  counts jsonb not null default '{}'::jsonb,
  counted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_deductions (
  receipt_number text primary key,
  day_key text not null,
  cash_box text not null
    check (cash_box in ('ESPECES', 'IRIS', 'VIREMENT', 'PAYPAL', 'ZEN', 'MOMOPAY', 'MOBILE_MONEY')),
  amount_eur numeric(12, 2) not null check (amount_eur >= 0),
  applied_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cash_deductions_day on public.cash_deductions (day_key);

alter table public.cash_counts enable row level security;
alter table public.cash_deductions enable row level security;

drop policy if exists "cash_counts_select" on public.cash_counts;
create policy "cash_counts_select"
  on public.cash_counts
  for select
  to anon, authenticated
  using (true);

drop policy if exists "cash_counts_insert" on public.cash_counts;
create policy "cash_counts_insert"
  on public.cash_counts
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "cash_counts_update" on public.cash_counts;
create policy "cash_counts_update"
  on public.cash_counts
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "cash_deductions_select" on public.cash_deductions;
create policy "cash_deductions_select"
  on public.cash_deductions
  for select
  to anon, authenticated
  using (true);

drop policy if exists "cash_deductions_insert" on public.cash_deductions;
create policy "cash_deductions_insert"
  on public.cash_deductions
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "cash_deductions_update" on public.cash_deductions;
create policy "cash_deductions_update"
  on public.cash_deductions
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "cash_deductions_delete" on public.cash_deductions;
create policy "cash_deductions_delete"
  on public.cash_deductions
  for delete
  to anon, authenticated
  using (true);

notify pgrst, 'reload schema';
