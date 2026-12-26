-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Soldes de caisse en ligne et mouvements
-- IRIS et virement bancaire partagent la caisse IRIS_VIREMENT (euros).
-- ============================================================================

create table if not exists public.cash_balances (
  cash_box text primary key
    check (cash_box in ('ESPECES', 'IRIS_VIREMENT', 'PAYPAL', 'ZEN', 'MOMOPAY', 'MOBILE_MONEY')),
  balance_eur numeric(12, 2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_box text not null
    check (cash_box in ('ESPECES', 'IRIS_VIREMENT', 'PAYPAL', 'ZEN', 'MOMOPAY', 'MOBILE_MONEY')),
  direction text not null check (direction in ('in', 'out')),
  amount_eur numeric(12, 2) not null check (amount_eur > 0),
  kind text not null
    check (kind in ('adjustment_in', 'adjustment_out', 'invoice_in', 'withdrawal_out', 'sortie_out')),
  receipt_number text unique,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_cash_movements_created
  on public.cash_movements (created_at desc);

insert into public.cash_balances (cash_box, balance_eur)
values
  ('ESPECES', 0),
  ('IRIS_VIREMENT', 0),
  ('PAYPAL', 0),
  ('ZEN', 0),
  ('MOMOPAY', 0),
  ('MOBILE_MONEY', 0)
on conflict (cash_box) do nothing;

alter table public.cash_balances enable row level security;
alter table public.cash_movements enable row level security;

drop policy if exists "cash_balances_select" on public.cash_balances;
create policy "cash_balances_select"
  on public.cash_balances
  for select
  to anon, authenticated
  using (true);

drop policy if exists "cash_balances_insert" on public.cash_balances;
create policy "cash_balances_insert"
  on public.cash_balances
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "cash_balances_update" on public.cash_balances;
create policy "cash_balances_update"
  on public.cash_balances
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "cash_movements_select" on public.cash_movements;
create policy "cash_movements_select"
  on public.cash_movements
  for select
  to anon, authenticated
  using (true);

drop policy if exists "cash_movements_insert" on public.cash_movements;
create policy "cash_movements_insert"
  on public.cash_movements
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "cash_movements_update" on public.cash_movements;
create policy "cash_movements_update"
  on public.cash_movements
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "cash_movements_delete" on public.cash_movements;
create policy "cash_movements_delete"
  on public.cash_movements
  for delete
  to anon, authenticated
  using (true);

notify pgrst, 'reload schema';
