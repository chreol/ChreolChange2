-- Ajoute le mode de paiement aux commandes baume déjà créées.

alter table public.baume_orders
  add column if not exists payment_method text not null default 'ESPECES',
  add column if not exists payment_details text;

alter table public.baume_orders
  drop constraint if exists baume_orders_payment_method_check;

alter table public.baume_orders
  add constraint baume_orders_payment_method_check
  check (payment_method in ('ESPECES', 'IRIS', 'VIREMENT', 'PAYPAL', 'ZEN'));

notify pgrst, 'reload schema';
