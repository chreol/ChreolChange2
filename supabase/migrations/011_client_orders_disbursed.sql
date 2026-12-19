-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Montant déboursé & marge sur commandes clients
-- ============================================================================

alter table public.client_orders
  add column if not exists actual_cost_eur numeric(14, 2),
  add column if not exists margin_eur numeric(14, 2) not null default 0;

notify pgrst, 'reload schema';
