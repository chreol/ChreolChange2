-- Preuve de paiement sur les commandes baume publiques.

alter table public.baume_orders
  add column if not exists payment_proof_path text,
  add column if not exists proof_expires_at timestamptz;

create index if not exists idx_baume_orders_proof
  on public.baume_orders (payment_proof_path)
  where payment_proof_path is not null;

-- Étendre la purge 7 jours aux preuves baume (même bucket proofs/).
create or replace function public.cleanup_expired_payment_proofs()
returns integer
language plpgsql
security definer
as $$
declare
  purged_count integer := 0;
  v_orders integer := 0;
  v_msgs integer := 0;
  v_baume integer := 0;
begin
  delete from storage.objects
  where bucket_id = 'receipts-files'
    and name like 'proofs/%'
    and created_at < (now() - interval '7 days');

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

  update public.client_messages
  set proof_path = null,
      proof_expires_at = null
  where proof_path is not null
    and (
      (proof_expires_at is not null and proof_expires_at < now())
      or created_at < (now() - interval '7 days')
    );
  get diagnostics v_msgs = row_count;

  update public.baume_orders
  set payment_proof_path = null,
      proof_expires_at = null,
      updated_at = now()
  where payment_proof_path is not null
    and (
      (proof_expires_at is not null and proof_expires_at < now())
      or created_at < (now() - interval '7 days')
    );
  get diagnostics v_baume = row_count;

  purged_count := v_orders + v_msgs + v_baume;
  return purged_count;
end;
$$;

grant execute on function public.cleanup_expired_payment_proofs() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
