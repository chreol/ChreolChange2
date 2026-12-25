-- Carnets admin : expéditeurs, bénéficiaires et rattachements.
-- Les reçus conservent leur propre copie des coordonnées.

create table if not exists public.contact_senders (
  id uuid primary key default gen_random_uuid(),
  full_name text not null default '',
  phone text not null,
  phone_digits text not null unique,
  email text,
  notes text,
  source text not null default 'manual',
  client_id uuid references public.client_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_contact_senders_name on public.contact_senders (full_name);

create table if not exists public.contact_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  full_name text not null default '',
  channel text not null check (channel in ('mobile_money', 'virement', 'paypal', 'contact')),
  country text,
  operator_name text,
  phone text,
  phone_digits text,
  iban text,
  bic text,
  bank_name text,
  paypal_type text,
  paypal_value text,
  email text,
  notes text,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_contact_beneficiaries_mm_phone
  on public.contact_beneficiaries (phone_digits)
  where channel = 'mobile_money' and phone_digits is not null and phone_digits <> '';

create unique index if not exists idx_contact_beneficiaries_iban
  on public.contact_beneficiaries (iban)
  where channel = 'virement' and iban is not null and iban <> '';

create unique index if not exists idx_contact_beneficiaries_paypal
  on public.contact_beneficiaries (paypal_value)
  where channel = 'paypal' and paypal_value is not null and paypal_value <> '';

create unique index if not exists idx_contact_beneficiaries_contact_phone
  on public.contact_beneficiaries (phone_digits)
  where channel = 'contact' and phone_digits is not null and phone_digits <> '';

create table if not exists public.contact_sender_beneficiaries (
  sender_id uuid not null references public.contact_senders(id) on delete cascade,
  beneficiary_id uuid not null references public.contact_beneficiaries(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sender_id, beneficiary_id)
);

alter table public.contact_senders enable row level security;
alter table public.contact_beneficiaries enable row level security;
alter table public.contact_sender_beneficiaries enable row level security;

drop policy if exists "contact_senders_all" on public.contact_senders;
create policy "contact_senders_all" on public.contact_senders
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "contact_beneficiaries_all" on public.contact_beneficiaries;
create policy "contact_beneficiaries_all" on public.contact_beneficiaries
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "contact_links_all" on public.contact_sender_beneficiaries;
create policy "contact_links_all" on public.contact_sender_beneficiaries
  for all to anon, authenticated using (true) with check (true);

notify pgrst, 'reload schema';
