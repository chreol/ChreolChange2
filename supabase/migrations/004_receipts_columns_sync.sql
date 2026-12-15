-- Synchronisation des colonnes manquantes sur `public.receipts` + rechargement du cache PostgREST
alter table public.receipts
  add column if not exists status text not null default 'ENCAISSE',
  add column if not exists service_executant text not null default 'Chreol Empire Transfert',
  add column if not exists canal text,
  add column if not exists amount_eur numeric(12, 2),
  add column if not exists commission numeric(12, 2),
  add column if not exists net_amount numeric(12, 2),
  add column if not exists net_amount_fcfa numeric(14, 0),
  add column if not exists recipient_data jsonb,
  add column if not exists sender_name text,
  add column if not exists sender_phone text,
  add column if not exists operator_name text,
  add column if not exists control_code text,
  add column if not exists pdf_url text,
  add column if not exists png_url text,
  add column if not exists email_sent_at timestamptz,
  add column if not exists telegram_sent_at timestamptz,
  add column if not exists last_error text,
  add column if not exists created_at timestamptz not null default now();

notify pgrst, 'reload schema';
