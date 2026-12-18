-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Messagerie bidirectionnelle & Rétention 7 jours
-- ============================================================================

-- 1. Colonnes de conversation bidirectionnelle & preuves dans client_messages
alter table public.client_messages
  add column if not exists sender_role text not null default 'client'
    check (sender_role in ('client', 'admin')),
  add column if not exists message_type text not null default 'TEXT'
    check (message_type in ('TEXT', 'PROOF_REQUEST', 'PROOF_SUBMITTED')),
  add column if not exists proof_path text,
  add column if not exists proof_expires_at timestamptz,
  add column if not exists is_read_by_admin boolean not null default false,
  add column if not exists is_read_by_client boolean not null default true;

create index if not exists idx_client_messages_unread_admin
  on public.client_messages (is_read_by_admin, created_at desc);

-- 2. Colonne d'expiration 7 jours pour les preuves de paiement sur client_orders
alter table public.client_orders
  add column if not exists proof_expires_at timestamptz;

update public.client_orders
set proof_expires_at = created_at + interval '7 days'
where payment_proof_path is not null
  and proof_expires_at is null;

-- 3. Fonction de purge automatique des preuves de paiement (> 7 jours)
create or replace function public.cleanup_expired_payment_proofs()
returns integer
language plpgsql
security definer
as $$
declare
  purged_count integer := 0;
  v_orders integer := 0;
  v_msgs integer := 0;
begin
  -- Purger les objets expirés du bucket receipts-files/proofs/
  delete from storage.objects
  where bucket_id = 'receipts-files'
    and name like 'proofs/%'
    and created_at < (now() - interval '7 days');

  -- Nettoyer les références sur client_orders
  update public.client_orders
  set payment_proof_path = null,
      proof_expires_at = null,
      updated_at = now()
  where payment_proof_path is not null
    and (
      (proof_expires_at is not null and proof_expires_at < now())
      or created_at < (now() - interval '7 days')
    );
  get diagnostics v_orders = row_count;

  -- Nettoyer les références sur client_messages
  update public.client_messages
  set proof_path = null,
      proof_expires_at = null
  where proof_path is not null
    and (
      (proof_expires_at is not null and proof_expires_at < now())
      or created_at < (now() - interval '7 days')
    );
  get diagnostics v_msgs = row_count;

  purged_count := v_orders + v_msgs;
  return purged_count;
end;
$$;

grant execute on function public.cleanup_expired_payment_proofs() to anon, authenticated, service_role;

-- Planification quotidienne via pg_cron si l'extension est disponible
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'chreol-cleanup-proofs-7d',
      '0 3 * * *',
      'select public.cleanup_expired_payment_proofs();'
    );
  end if;
exception when others then
  null;
end $$;

notify pgrst, 'reload schema';
