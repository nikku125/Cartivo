-- Cartivo E-Commerce Platform
-- Migration 003: Automatically create a public.profiles row on Supabase Auth signup
-- Security design:
--   - Function lives in the non-exposed `private` schema.
--   - Runs strictly AFTER INSERT on auth.users (never on UPDATE), so users cannot
--     escalate their role later by modifying user_metadata.
--   - Allows only 'customer' or 'seller' during initial marketplace signup.
--   - Column-level UPDATE grants on public.profiles exclude `role` and `is_verified_seller`.
--   - Always sets `is_verified_seller = false` on signup.

create schema if not exists private;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requested_role text;
  v_role text;
  v_full_name text;
  v_store_name text;
  v_base_slug text;
  v_store_slug text;
begin
  v_requested_role := lower(trim(coalesce(new.raw_user_meta_data ->> 'requested_role', 'customer')));
  v_role := case when v_requested_role = 'seller' then 'seller' else 'customer' end;

  v_full_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  if v_role = 'seller' then
    v_store_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'store_name', '')), '');
    if v_store_name is not null then
      v_base_slug := trim(both '-' from regexp_replace(lower(v_store_name), '[^a-z0-9]+', '-', 'g'));
      if v_base_slug = '' then
        v_base_slug := 'store';
      end if;
      v_store_slug := v_base_slug || '-' || left(new.id::text, 6);
    end if;
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    role,
    store_name,
    store_slug,
    is_verified_seller
  )
  values (
    new.id,
    new.email,
    v_full_name,
    v_role,
    v_store_name,
    v_store_slug,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
