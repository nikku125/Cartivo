-- Cartivo-Production Migration 02: Private Helpers, Explicit API Grants, RLS Policies & Storage
-- Run SECOND in Supabase SQL Editor on Cartivo-Production (after 01_schema_and_extensions.sql).
-- Includes EXPLICIT schema & table grants because automatic Data API exposure for new tables
-- is disabled in production Supabase projects.

-- =========================================================
-- 1. SCHEMA USAGE GRANTS
-- =========================================================
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;

-- =========================================================
-- 2. PRIVATE AUTHORIZATION & LOOKUP HELPERS
-- =========================================================
create or replace function private.is_seller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'seller'
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

create or replace function private.is_cart_owner(p_cart_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.carts c
    where c.id = p_cart_id
      and c.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_order_customer(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders o
    where o.id = p_order_id
      and o.customer_id = (select auth.uid())
  );
$$;

create or replace function private.is_order_seller(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.order_items oi
    where oi.order_id = p_order_id
      and oi.seller_id = (select auth.uid())
  );
$$;

create or replace function private.resolve_commission_rule(
  p_seller_id uuid,
  p_category_id uuid
)
returns table (rule_id uuid, rate numeric(5, 2))
language sql
stable
security definer
set search_path = ''
as $$
  select pc.id as rule_id, pc.commission_rate as rate
  from public.platform_commissions pc
  where pc.is_active = true
    and pc.effective_from <= now()
    and (
      (pc.scope = 'seller' and pc.seller_id = p_seller_id) or
      (pc.scope = 'category' and p_category_id is not null and pc.category_id = p_category_id) or
      (pc.scope = 'global')
    )
  order by
    case pc.scope
      when 'seller' then 1
      when 'category' then 2
      else 3
    end,
    pc.effective_from desc
  limit 1;
$$;

revoke execute on function private.is_seller() from public, anon;
revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.is_cart_owner(uuid) from public, anon;
revoke execute on function private.is_order_customer(uuid) from public, anon;
revoke execute on function private.is_order_seller(uuid) from public, anon;
revoke execute on function private.resolve_commission_rule(uuid, uuid) from public, anon, authenticated;

grant execute on function private.is_seller() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_cart_owner(uuid) to authenticated;
grant execute on function private.is_order_customer(uuid) to authenticated;
grant execute on function private.is_order_seller(uuid) to authenticated;
grant execute on function private.resolve_commission_rule(uuid, uuid) to service_role;

-- =========================================================
-- 3. EXPLICIT LEAST-PRIVILEGE TABLE & COLUMN GRANTS
-- =========================================================
revoke all on table
  public.profiles,
  public.categories,
  public.products,
  public.carts,
  public.cart_items,
  public.orders,
  public.order_items,
  public.wishlists,
  public.platform_commissions,
  public.seller_payment_methods,
  public.payments,
  public.seller_payouts
from public, anon, authenticated;

-- Service role needs full explicit grants for webhooks, Razorpay verification & admin APIs
grant all on table
  public.profiles,
  public.categories,
  public.products,
  public.carts,
  public.cart_items,
  public.orders,
  public.order_items,
  public.wishlists,
  public.platform_commissions,
  public.seller_payment_methods,
  public.payments,
  public.seller_payouts
to service_role;

-- Public read-only catalog exposure
grant select on table public.categories to anon, authenticated;
grant select on table public.products to anon, authenticated;

-- Profiles: read via RLS; update ONLY non-privileged fields (excludes role, email, is_verified_seller)
grant select on table public.profiles to authenticated;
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

-- Products: sellers & admins manage listings
grant insert, update, delete on table public.products to authenticated;

-- Carts, Cart Items & Wishlists
grant select, insert, update, delete on table public.carts to authenticated;
grant select, insert, update, delete on table public.cart_items to authenticated;
grant select, insert, delete on table public.wishlists to authenticated;

-- Orders & Order Items: NO direct client INSERT or UPDATE.
-- All order status transitions, cancellations, refunds & archival go strictly through RPCs.
grant select on table public.orders to authenticated;
grant select on table public.order_items to authenticated;

-- Commissions: read-only to authenticated users (writes via admin RPC / service_role only)
grant select on table public.platform_commissions to authenticated;

-- Seller Payment Methods: sellers manage own payout destinations.
-- SELECT excludes account_number_encrypted ciphertext (server-only via service_role).
-- UPDATE excludes is_verified, verified_at, verified_by, method_type & Route IDs.
grant select (
  id,
  seller_id,
  method_type,
  label,
  upi_id,
  account_holder_name,
  bank_name,
  account_number_last4,
  ifsc_code,
  is_default,
  is_verified,
  verified_at,
  verified_by,
  is_active,
  created_at,
  updated_at
) on table public.seller_payment_methods to authenticated;
grant insert, delete on table public.seller_payment_methods to authenticated;
grant update (
  label,
  upi_id,
  account_holder_name,
  bank_name,
  account_number_last4,
  account_number_encrypted,
  ifsc_code,
  is_default,
  is_active
) on table public.seller_payment_methods to authenticated;

-- Payments & Seller Payouts: read-only (writes strictly via RPCs / service_role)
grant select on table public.payments to authenticated;
grant select on table public.seller_payouts to authenticated;

-- =========================================================
-- 4. ENABLE ROW LEVEL SECURITY ON ALL 12 EXPOSED TABLES
-- =========================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.wishlists enable row level security;
alter table public.platform_commissions enable row level security;
alter table public.seller_payment_methods enable row level security;
alter table public.payments enable row level security;
alter table public.seller_payouts enable row level security;

-- =========================================================
-- 5. CONSOLIDATED RLS POLICIES (zero duplicate permissive policies)
-- =========================================================

-- PROFILES
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or (select private.is_admin()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- CATEGORIES
drop policy if exists categories_select_active on public.categories;
create policy categories_select_active
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

-- PRODUCTS
drop policy if exists products_select_anon_active on public.products;
create policy products_select_anon_active
  on public.products for select
  to anon
  using (is_active = true);

drop policy if exists products_select_authenticated on public.products;
create policy products_select_authenticated
  on public.products for select
  to authenticated
  using (
    is_active = true
    or (select auth.uid()) = seller_id
    or (select private.is_admin())
  );

drop policy if exists products_insert_seller on public.products;
create policy products_insert_seller
  on public.products for insert
  to authenticated
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

drop policy if exists products_update_seller on public.products;
create policy products_update_seller
  on public.products for update
  to authenticated
  using (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  )
  with check (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

drop policy if exists products_delete_seller on public.products;
create policy products_delete_seller
  on public.products for delete
  to authenticated
  using (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

-- CARTS
drop policy if exists carts_select_own on public.carts;
create policy carts_select_own
  on public.carts for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists carts_insert_own on public.carts;
create policy carts_insert_own
  on public.carts for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists carts_update_own on public.carts;
create policy carts_update_own
  on public.carts for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists carts_delete_own on public.carts;
create policy carts_delete_own
  on public.carts for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- CART_ITEMS
drop policy if exists cart_items_select_own on public.cart_items;
create policy cart_items_select_own
  on public.cart_items for select
  to authenticated
  using ((select private.is_cart_owner(cart_id)));

drop policy if exists cart_items_insert_own on public.cart_items;
create policy cart_items_insert_own
  on public.cart_items for insert
  to authenticated
  with check (
    (select private.is_cart_owner(cart_id))
    and exists (
      select 1 from public.products p
      where p.id = cart_items.product_id and p.is_active = true
    )
  );

drop policy if exists cart_items_update_own on public.cart_items;
create policy cart_items_update_own
  on public.cart_items for update
  to authenticated
  using ((select private.is_cart_owner(cart_id)))
  with check ((select private.is_cart_owner(cart_id)));

drop policy if exists cart_items_delete_own on public.cart_items;
create policy cart_items_delete_own
  on public.cart_items for delete
  to authenticated
  using ((select private.is_cart_owner(cart_id)));

-- ORDERS
drop policy if exists orders_select_customer_or_seller on public.orders;
create policy orders_select_customer_or_seller
  on public.orders for select
  to authenticated
  using (
    (select auth.uid()) = customer_id
    or ((select private.is_seller()) and (select private.is_order_seller(id)))
    or (select private.is_admin())
  );

-- ORDER_ITEMS
drop policy if exists order_items_select_customer_or_seller on public.order_items;
create policy order_items_select_customer_or_seller
  on public.order_items for select
  to authenticated
  using (
    (select private.is_order_customer(order_id))
    or ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

-- Direct seller UPDATE on order_items is intentionally disabled.
-- Sellers transition fulfillment statuses strictly through public.seller_update_order_item_status().
drop policy if exists order_items_update_seller on public.order_items;

-- WISHLISTS
drop policy if exists wishlists_select_own on public.wishlists;
create policy wishlists_select_own
  on public.wishlists for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists wishlists_insert_own on public.wishlists;
create policy wishlists_insert_own
  on public.wishlists for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.products p
      where p.id = wishlists.product_id and p.is_active = true
    )
  );

drop policy if exists wishlists_delete_own on public.wishlists;
create policy wishlists_delete_own
  on public.wishlists for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- PLATFORM_COMMISSIONS
drop policy if exists platform_commissions_select_active on public.platform_commissions;
create policy platform_commissions_select_active
  on public.platform_commissions for select
  to authenticated
  using (is_active = true or (select private.is_admin()));

-- SELLER_PAYMENT_METHODS
drop policy if exists seller_payment_methods_select_own on public.seller_payment_methods;
create policy seller_payment_methods_select_own
  on public.seller_payment_methods for select
  to authenticated
  using (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

drop policy if exists seller_payment_methods_insert_own on public.seller_payment_methods;
create policy seller_payment_methods_insert_own
  on public.seller_payment_methods for insert
  to authenticated
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
    and is_verified = false
  );

drop policy if exists seller_payment_methods_update_own on public.seller_payment_methods;
create policy seller_payment_methods_update_own
  on public.seller_payment_methods for update
  to authenticated
  using ((select auth.uid()) = seller_id and (select private.is_seller()))
  with check ((select auth.uid()) = seller_id and (select private.is_seller()));

drop policy if exists seller_payment_methods_delete_own on public.seller_payment_methods;
create policy seller_payment_methods_delete_own
  on public.seller_payment_methods for delete
  to authenticated
  using ((select auth.uid()) = seller_id and (select private.is_seller()));

-- PAYMENTS
drop policy if exists payments_select_customer_own on public.payments;
create policy payments_select_customer_own
  on public.payments for select
  to authenticated
  using ((select auth.uid()) = customer_id or (select private.is_admin()));

-- SELLER_PAYOUTS
drop policy if exists seller_payouts_select_seller_own on public.seller_payouts;
create policy seller_payouts_select_seller_own
  on public.seller_payouts for select
  to authenticated
  using (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

-- =========================================================
-- 6. STORAGE BUCKETS & STORAGE RLS POLICIES
--    (Includes FIX: admins can delete removed product images!)
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'product-images',
    'product-images',
    true,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  ),
  (
    'avatars',
    'avatars',
    true,
    2097152, -- 2 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- product-images policies
drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists product_images_seller_insert on storage.objects;
create policy product_images_seller_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (select private.is_seller())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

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

drop policy if exists product_images_seller_delete on storage.objects;
create policy product_images_seller_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (
      ((select private.is_seller()) and (storage.foldername(name))[1] = (select auth.uid())::text)
      or (select private.is_admin())
    )
  );

-- avatars policies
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
