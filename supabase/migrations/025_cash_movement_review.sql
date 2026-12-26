-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Contrôle des mouvements de caisse
-- ============================================================================

alter table public.cash_movements
  add column if not exists review_status text not null default 'pending';

alter table public.cash_movements
  drop constraint if exists cash_movements_review_status_check;

alter table public.cash_movements
  add constraint cash_movements_review_status_check
  check (review_status in ('pending', 'exact', 'review'));

notify pgrst, 'reload schema';
