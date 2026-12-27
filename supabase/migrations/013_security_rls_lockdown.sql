-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Verrouillage RLS (Anti-falsification & Anti-XSS)
-- ============================================================================
-- Principe :
--   - `anon` ne peut PLUS modifier (UPDATE) ni supprimer (DELETE) aucune table
--     métier (`client_orders`, `client_profiles`, `client_messages`, `receipts`).
--   - `anon` ne peut PLUS insérer de `receipts` directement.
--   - Les insertions publiques (`client_orders`, `client_profiles`, `client_messages`)
--     sont strictement contraintes (statut forcé à EN_ATTENTE, blocage @example.com
--     et payloads XSS <script / onerror= / <img).
--   - Toutes les actions Admin passent par l'Edge Function `admin-api`
--     authentifiée par `admin_sessions` (service_role).
-- ============================================================================

-- 1. client_orders : INSERT public contraint, aucun UPDATE/DELETE anon
drop policy if exists "client_orders_insert" on public.client_orders;
create policy "client_orders_insert"
  on public.client_orders
  for insert
  to anon, authenticated
  with check (
    status = 'EN_ATTENTE'
    and actual_cost_eur is null
    and coalesce(margin_eur, 0) = 0
    and linked_receipt_number is null
    and amount_sent > 0
    and amount_sent <= 50000
    and coalesce(client_email, '') !~* '@(example|test)\.'
    and coalesce(client_name, '') !~* '(<script|<img|onerror=|javascript:)'
    and coalesce(beneficiary_name, '') !~* '(<script|<img|onerror=|javascript:)'
    and order_number !~* '^ARTEX'
  );

drop policy if exists "client_orders_update" on public.client_orders;
drop policy if exists "client_orders_delete" on public.client_orders;

-- 2. client_profiles : INSERT public contraint, aucun UPDATE/DELETE anon
drop policy if exists "client_profiles_insert" on public.client_profiles;
create policy "client_profiles_insert"
  on public.client_profiles
  for insert
  to anon, authenticated
  with check (
    is_blocked = false
    and admin_notes is null
    and coalesce(email, '') !~* '@(example|test)\.'
    and coalesce(full_name, '') !~* '(<script|<img|onerror=|javascript:|^Artex)'
  );

drop policy if exists "client_profiles_update" on public.client_profiles;
drop policy if exists "client_profiles_delete" on public.client_profiles;

-- 3. client_messages : INSERT client uniquement, aucun UPDATE/DELETE anon
drop policy if exists "client_messages_insert" on public.client_messages;
create policy "client_messages_insert"
  on public.client_messages
  for insert
  to anon, authenticated
  with check (
    sender_role = 'client'
    and status = 'NOUVEAU'
    and coalesce(sender_email, '') !~* '@(example|test)\.'
    and coalesce(sender_name, '') !~* '(<script|<img|onerror=|javascript:)'
    and coalesce(message, '') !~* '(<script|onerror=)'
  );

drop policy if exists "client_messages_update" on public.client_messages;
drop policy if exists "client_messages_delete" on public.client_messages;

-- 4. receipts : verrouillage complet en écriture pour anon (Admin via service_role uniquement)
drop policy if exists "receipts_insert_anon" on public.receipts;
drop policy if exists "receipts_update_anon" on public.receipts;
drop policy if exists "receipts_delete_anon" on public.receipts;

notify pgrst, 'reload schema';
