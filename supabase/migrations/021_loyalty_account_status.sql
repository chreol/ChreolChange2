-- Activation / désactivation des comptes clients, en plus du blocage existant.
-- Les cartes de fidélité ont déjà is_blocked et is_active (014).

alter table public.client_profiles
  add column if not exists is_active boolean not null default true;

notify pgrst, 'reload schema';
