-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Comptabilité complète, Marge coût réel & Erreurs
-- ============================================================================

alter table public.receipts
  add column if not exists actual_cost_eur numeric(14, 2),
  add column if not exists margin_eur numeric(14, 2) not null default 0,
  add column if not exists adjustment_type text not null default 'NONE'
    check (adjustment_type in ('NONE', 'MARGIN', 'BONUS', 'LOSS', 'ERROR')),
  add column if not exists adjustment_amount_eur numeric(14, 2) not null default 0,
  add column if not exists adjustment_reason text,
  add column if not exists linked_receipt_number text,
  add column if not exists is_accounting_only boolean not null default false;

create index if not exists idx_receipts_adjustment_type
  on public.receipts (adjustment_type, created_at desc);

create index if not exists idx_receipts_linked_number
  on public.receipts (linked_receipt_number);

notify pgrst, 'reload schema';
