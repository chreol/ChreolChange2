-- Relie chaque commande baume publique à la facture / reçu émis.

alter table public.baume_orders
  add column if not exists linked_receipt_number text;

create index if not exists idx_baume_orders_linked_receipt
  on public.baume_orders (linked_receipt_number)
  where linked_receipt_number is not null;

notify pgrst, 'reload schema';
