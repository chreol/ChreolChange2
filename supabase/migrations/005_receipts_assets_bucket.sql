-- ============================================================================
-- CHREOL EMPIRE TRANSFERT — Bucket public pour les images d'email Brevo
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts-assets',
  'receipts-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "receipts_assets_public_read" on storage.objects;
create policy "receipts_assets_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'receipts-assets');

drop policy if exists "receipts_assets_anon_insert" on storage.objects;
create policy "receipts_assets_anon_insert"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'receipts-assets');

drop policy if exists "receipts_assets_anon_update" on storage.objects;
create policy "receipts_assets_anon_update"
  on storage.objects
  for update
  to anon, authenticated
  using (bucket_id = 'receipts-assets')
  with check (bucket_id = 'receipts-assets');
