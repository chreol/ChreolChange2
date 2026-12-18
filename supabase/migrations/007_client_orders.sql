-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Comptes Clients (#50001+), Blocage & Preuves
-- ============================================================================

create sequence if not exists public.client_member_seq start 50001 increment 1;

create table if not exists public.client_profiles (
  id uuid primary key default gen_random_uuid(),
  member_number bigint not null unique default nextval('public.client_member_seq'),
  email text unique,
  full_name text not null,
  phone text not null,
  avatar_url text,
  auth_provider text not null default 'local' check (auth_provider in ('google', 'local')),
  google_sub text unique,
  password_hash text,
  wants_email_updates boolean not null default false,
  is_blocked boolean not null default false,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.client_profiles
  add column if not exists member_number bigint unique default nextval('public.client_member_seq'),
  add column if not exists wants_email_updates boolean not null default false,
  add column if not exists is_blocked boolean not null default false,
  add column if not exists admin_notes text;

create index if not exists idx_client_profiles_phone on public.client_profiles (phone);
create index if not exists idx_client_profiles_email on public.client_profiles (email);
create index if not exists idx_client_profiles_member on public.client_profiles (member_number desc);

create table if not exists public.client_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  client_id uuid references public.client_profiles(id) on delete set null,
  client_name text not null,
  client_phone text not null,
  client_email text,
  direction text not null check (direction in ('EUR_TO_CFA', 'CFA_TO_EUR')),
  service_type text not null check (service_type in ('MM_ENVOI', 'MM_RETRAIT', 'VIREMENT', 'PAYPAL')),
  country text,
  operator_name text,
  beneficiary_name text,
  beneficiary_contact text,
  amount_sent numeric(14, 2) not null check (amount_sent > 0),
  currency_sent text not null default 'EUR',
  commission_eur numeric(12, 2) not null default 0,
  net_receive numeric(14, 2) not null default 0,
  currency_receive text not null default 'FCFA',
  status text not null default 'EN_ATTENTE'
    check (status in ('EN_ATTENTE', 'ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE')),
  notes text,
  payment_proof_path text,
  linked_receipt_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.client_orders
  add column if not exists payment_proof_path text;

create index if not exists idx_client_orders_created on public.client_orders (created_at desc);
create index if not exists idx_client_orders_client on public.client_orders (client_id);
create index if not exists idx_client_orders_number on public.client_orders (order_number);

alter table public.client_profiles enable row level security;
alter table public.client_orders enable row level security;

drop policy if exists "client_profiles_select" on public.client_profiles;
create policy "client_profiles_select" on public.client_profiles for select to anon, authenticated using (true);

drop policy if exists "client_profiles_insert" on public.client_profiles;
create policy "client_profiles_insert" on public.client_profiles for insert to anon, authenticated with check (true);

drop policy if exists "client_profiles_update" on public.client_profiles;
create policy "client_profiles_update" on public.client_profiles for update to anon, authenticated using (true) with check (true);

drop policy if exists "client_profiles_delete" on public.client_profiles;
create policy "client_profiles_delete" on public.client_profiles for delete to anon, authenticated using (true);

drop policy if exists "client_orders_select" on public.client_orders;
create policy "client_orders_select" on public.client_orders for select to anon, authenticated using (true);

drop policy if exists "client_orders_insert" on public.client_orders;
create policy "client_orders_insert" on public.client_orders for insert to anon, authenticated with check (true);

drop policy if exists "client_orders_update" on public.client_orders;
create policy "client_orders_update" on public.client_orders for update to anon, authenticated using (true) with check (true);

drop policy if exists "client_orders_delete" on public.client_orders;
create policy "client_orders_delete" on public.client_orders for delete to anon, authenticated using (true);

-- Autoriser les preuves de paiement dans le bucket privé `receipts-files` (images & PDF)
update storage.buckets
set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
where id = 'receipts-files';

notify pgrst, 'reload schema';
