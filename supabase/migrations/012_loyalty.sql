-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Cartes de fidélité, points et parrainage
-- 1 point = 1 euro réellement envoyé, commission exclue
-- 100 points = 1 euro de frais offerts
-- ============================================================================

alter table public.client_profiles
  add column if not exists phone_digits text;

update public.client_profiles
set phone_digits = regexp_replace(coalesce(phone, ''), '\D', '', 'g')
where phone_digits is null or phone_digits = '';

create index if not exists idx_client_profiles_phone_digits on public.client_profiles (phone_digits);

create sequence if not exists public.loyalty_guest_seq start 80001 increment 1;

create or replace function public.next_loyalty_guest_number()
returns bigint
language sql
as $$
  select nextval('public.loyalty_guest_seq');
$$;

create table if not exists public.loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  card_number text not null unique,
  client_id uuid unique references public.client_profiles(id) on delete set null,
  first_name text not null,
  last_name text not null default '',
  full_name text not null,
  phone text not null,
  phone_digits text not null,
  email text not null,
  points_balance integer not null default 0 check (points_balance >= 0),
  referred_by uuid references public.loyalty_cards(id) on delete set null,
  referral_rewarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_loyalty_cards_phone on public.loyalty_cards (phone_digits);
create index if not exists idx_loyalty_cards_email on public.loyalty_cards (email);

create table if not exists public.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.loyalty_cards(id) on delete cascade,
  order_id uuid references public.client_orders(id) on delete set null,
  kind text not null check (kind in ('EARN', 'REDEEM', 'TRANSFER_OUT', 'TRANSFER_IN', 'REFERRAL', 'REFUND', 'ADJUST')),
  points integer not null,
  balance_after integer not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_loyalty_ledger_card on public.loyalty_ledger (card_id, created_at desc);

alter table public.client_orders
  add column if not exists loyalty_card_id uuid references public.loyalty_cards(id) on delete set null,
  add column if not exists loyalty_points_earned integer not null default 0,
  add column if not exists loyalty_discount_eur numeric(12, 2) not null default 0,
  add column if not exists loyalty_points_spent integer not null default 0,
  add column if not exists loyalty_credited_at timestamptz;

create unique index if not exists idx_loyalty_ledger_earn_once
  on public.loyalty_ledger (order_id)
  where kind = 'EARN' and order_id is not null;

alter table public.loyalty_cards enable row level security;
alter table public.loyalty_ledger enable row level security;

-- Lecture publique limitée aux champs de la carte, sans le solde.
drop policy if exists "loyalty_cards_public_read" on public.loyalty_cards;
create policy "loyalty_cards_public_read" on public.loyalty_cards
  for select to anon, authenticated
  using (true);

notify pgrst, 'reload schema';
