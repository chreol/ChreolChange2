-- Autorise l'admin (clé anon, comme le reste du panneau) à supprimer les commandes baume
-- et à mettre à jour / supprimer commandes et factures déjà couvertes par les politiques existantes.

drop policy if exists "baume_orders_delete" on public.baume_orders;
create policy "baume_orders_delete"
  on public.baume_orders
  for delete
  to anon, authenticated
  using (true);

notify pgrst, 'reload schema';
