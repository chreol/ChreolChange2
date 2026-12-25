-- ============================================================================
-- CHREOL EMPIRE — Commandes publiques Baume François / Baume Leon
-- ============================================================================

create table if not exists public.baume_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  client_name text not null,
  client_phone text not null,
  client_email text,
  product_id text not null check (product_id in ('francois', 'leon')),
  product_name text not null,
  quantity integer not null check (quantity >= 1 and quantity <= 99),
  unit_price_eur numeric(12, 2) not null default 5 check (unit_price_eur > 0),
  delivery_fee_eur numeric(12, 2) not null default 0 check (delivery_fee_eur >= 0),
  total_eur numeric(12, 2) not null check (total_eur > 0),
  fulfillment text not null check (fulfillment in ('RETRAIT', 'LIVRAISON')),
  delivery_address text,
  pickup_place text,
  payment_method text not null default 'ESPECES'
    check (payment_method in ('ESPECES', 'IRIS', 'VIREMENT', 'PAYPAL', 'ZEN')),
  payment_details text,
  status text not null default 'EN_ATTENTE'
    check (status in ('EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint baume_orders_delivery_requires_address
    check (
      fulfillment <> 'LIVRAISON'
      or (
        delivery_address is not null
        and length(trim(delivery_address)) >= 8
        and client_email is not null
        and length(trim(client_email)) >= 5
      )
    )
);

create index if not exists idx_baume_orders_created on public.baume_orders (created_at desc);
create index if not exists idx_baume_orders_number on public.baume_orders (order_number);
create index if not exists idx_baume_orders_status on public.baume_orders (status);

alter table public.baume_orders enable row level security;

drop policy if exists "baume_orders_select" on public.baume_orders;
create policy "baume_orders_select" on public.baume_orders for select to anon, authenticated using (true);

drop policy if exists "baume_orders_insert" on public.baume_orders;
create policy "baume_orders_insert" on public.baume_orders for insert to anon, authenticated with check (true);

drop policy if exists "baume_orders_update" on public.baume_orders;
create policy "baume_orders_update" on public.baume_orders for update to anon, authenticated using (true) with check (true);

notify pgrst, 'reload schema';
