-- Cartivo E-Commerce Platform
-- Migration 004: Supabase Storage bucket & RLS policies for product images
-- Security rules:
--   - Public read access for displaying catalog images to shoppers.
--   - Only authenticated sellers can upload, update (upsert), or delete images.
--   - Sellers are strictly scoped to their own `<seller_id>/` folder prefix.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MB max per image
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for product images
drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

-- Sellers can upload images only inside their own `<auth.uid()>/` folder
drop policy if exists product_images_seller_insert on storage.objects;
create policy product_images_seller_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (select private.is_seller())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Sellers can replace/update only their own images (required for upsert)
drop policy if exists product_images_seller_update on storage.objects;
create policy product_images_seller_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (select private.is_seller())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'product-images'
    and (select private.is_seller())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Sellers can delete only their own images
drop policy if exists product_images_seller_delete on storage.objects;
create policy product_images_seller_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (select private.is_seller())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
