-- Blocage et désactivation des cartes de fidélité par l'admin.

alter table public.loyalty_cards
  add column if not exists is_blocked boolean not null default false,
  add column if not exists is_active boolean not null default true;

notify pgrst, 'reload schema';
