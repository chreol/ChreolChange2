-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Service type, statut PAYE & motif doublon
-- ============================================================================

alter table public.receipts
  add column if not exists service_type text,
  add column if not exists duplicate_note text;

alter table public.receipts drop constraint if exists receipts_status_check;
alter table public.receipts add constraint receipts_status_check
  check (status in ('ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'));

create index if not exists idx_receipts_service_type on public.receipts (service_type);

notify pgrst, 'reload schema';
