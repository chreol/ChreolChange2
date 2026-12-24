-- Parrainage tardif, bonus admin et unicité des cartes de fidélité.

alter table public.loyalty_cards
  add column if not exists referral_applied_at timestamptz;

create unique index if not exists idx_loyalty_cards_email_unique
  on public.loyalty_cards (lower(email));

create unique index if not exists idx_loyalty_cards_phone_unique
  on public.loyalty_cards (phone_digits)
  where phone_digits <> '';

alter table public.loyalty_ledger drop constraint if exists loyalty_ledger_kind_check;
alter table public.loyalty_ledger
  add constraint loyalty_ledger_kind_check
  check (kind in ('EARN', 'REDEEM', 'TRANSFER_OUT', 'TRANSFER_IN', 'REFERRAL', 'REFUND', 'ADJUST', 'BONUS'));

create unique index if not exists idx_loyalty_ledger_referral_order
  on public.loyalty_ledger (order_id)
  where kind = 'REFERRAL' and order_id is not null;

notify pgrst, 'reload schema';
