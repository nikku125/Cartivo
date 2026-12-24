-- Cartivo E-Commerce Platform
-- Migration 007: Extended My Profile fields (gender, date_of_birth, bio) + avatars Storage bucket
-- Security rules:
--   - Column-level UPDATE grant strictly excludes `role`, `is_verified_seller`, and `email`.
--   - Avatars bucket allows public read; authenticated users can only upload/update/delete inside their own `<auth.uid()>/` folder.

alter table public.profiles
  add column if not exists gender text check (
    gender is null or gender in ('male', 'female', 'other', 'prefer_not_to_say')
  ),
  add column if not exists date_of_birth date,
  add column if not exists bio text;

grant update (
  full_name,
  avatar_url,
  phone,
  gender,
  date_of_birth,
  bio,
  store_name,
  store_slug,
  store_description
) on table public.profiles to authenticated;

-- Avatars bucket (2 MB max per image)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists avatars_user_insert on storage.objects;
create policy avatars_user_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatars_user_update on storage.objects;
create policy avatars_user_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatars_user_delete on storage.objects;
create policy avatars_user_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
