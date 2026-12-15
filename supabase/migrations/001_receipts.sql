-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Schéma Supabase (Database + Private Storage + RLS)
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Table principale des reçus
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  status text not null default 'ENCAISSE'
    check (status in ('ENCAISSE', 'EN_COURS', 'ENVOYE', 'ANNULE')),
  service_executant text not null default 'Chreol Empire Transfert',
  canal text not null
    check (canal in ('mobile_money', 'virement', 'paypal')),
  amount_eur numeric(12, 2) not null check (amount_eur > 0),
  commission numeric(12, 2) not null check (commission >= 0),
  net_amount numeric(12, 2) not null check (net_amount >= 0),
  net_amount_fcfa numeric(14, 0),
  recipient_data jsonb not null,
  sender_name text,
  sender_phone text not null,
  operator_name text not null,
  control_code text not null,
  pdf_url text,
  png_url text,
  email_sent_at timestamptz,
  telegram_sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists idx_receipts_created_at on public.receipts (created_at desc);
create index if not exists idx_receipts_status on public.receipts (status);

-- 2. RLS sur la table receipts
alter table public.receipts enable row level security;

-- Politiques pour la clé anon (outil admin)
-- Note : si vous ajoutez Supabase Auth ultérieurement, remplacez `to anon` par `to authenticated`.
drop policy if exists "receipts_select_anon" on public.receipts;
create policy "receipts_select_anon"
  on public.receipts
  for select
  to anon, authenticated
  using (true);

drop policy if exists "receipts_insert_anon" on public.receipts;
create policy "receipts_insert_anon"
  on public.receipts
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "receipts_update_anon" on public.receipts;
create policy "receipts_update_anon"
  on public.receipts
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "receipts_delete_anon" on public.receipts;
create policy "receipts_delete_anon"
  on public.receipts
  for delete
  to anon, authenticated
  using (true);

-- 3. Bucket Storage privé pour PDF et PNG
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts-files',
  'receipts-files',
  false,
  10485760,
  array['image/png', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/png', 'application/pdf'];

-- 4. Politiques RLS sur storage.objects pour le bucket privé `receipts-files`
drop policy if exists "receipts_files_select" on storage.objects;
create policy "receipts_files_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'receipts-files');

drop policy if exists "receipts_files_insert" on storage.objects;
create policy "receipts_files_insert"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'receipts-files');

drop policy if exists "receipts_files_update" on storage.objects;
create policy "receipts_files_update"
  on storage.objects
  for update
  to anon, authenticated
  using (bucket_id = 'receipts-files')
  with check (bucket_id = 'receipts-files');

drop policy if exists "receipts_files_delete" on storage.objects;
create policy "receipts_files_delete"
  on storage.objects
  for delete
  to anon, authenticated
  using (bucket_id = 'receipts-files');
