-- Cartivo E-Commerce Platform
-- Migration 002: Row Level Security (RLS), private helpers, and least-privilege grants
-- Security rules:
--   - Uses TO anon / TO authenticated (never deprecated auth.role()).
--   - Wraps auth.uid() in (select auth.uid()) for optimal per-statement evaluation.
--   - Avoids RLS recursion between orders and order_items via non-exposed private helpers.
--   - Column-level UPDATE grants prevent self-escalation of role or is_verified_seller.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Helper: check if the current authenticated user is a seller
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

-- Helper: check if the current authenticated user owns a cart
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

-- Helper: check if the current authenticated user is the customer of an order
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

-- Helper: check if the current authenticated user sells at least one item in an order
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

revoke execute on function private.is_seller() from public, anon;
revoke execute on function private.is_cart_owner(uuid) from public, anon;
revoke execute on function private.is_order_customer(uuid) from public, anon;
revoke execute on function private.is_order_seller(uuid) from public, anon;

grant execute on function private.is_seller() to authenticated;
grant execute on function private.is_cart_owner(uuid) to authenticated;
grant execute on function private.is_order_customer(uuid) to authenticated;
grant execute on function private.is_order_seller(uuid) to authenticated;

-- Reset broad default privileges and apply explicit least-privilege grants
revoke all on table
  public.profiles,
  public.categories,
  public.products,
  public.carts,
  public.cart_items,
  public.orders,
  public.order_items,
  public.wishlists
from public, anon, authenticated;

-- Public browsing (read-only on active catalog tables)
grant select on table public.categories to anon, authenticated;
grant select on table public.products to anon, authenticated;

-- Profiles: users read their own profile and can update non-privileged fields only
-- (prevents users from updating role or is_verified_seller directly)
grant select on table public.profiles to authenticated;
grant update (full_name, avatar_url, phone, store_name, store_slug, store_description)
  on table public.profiles to authenticated;

-- Products: sellers manage their own listings
grant insert, update, delete on table public.products to authenticated;

-- Carts & Cart Items: authenticated owners manage their own carts
grant select, insert, update, delete on table public.carts to authenticated;
grant select, insert, update, delete on table public.cart_items to authenticated;

-- Orders & Order Items: customers create/read own; sellers read relevant orders & update fulfillment_status
grant select, insert on table public.orders to authenticated;
grant select, insert on table public.order_items to authenticated;
grant update (fulfillment_status) on table public.order_items to authenticated;

-- Wishlists: owners manage their own saved items
grant select, insert, delete on table public.wishlists to authenticated;

-- Enable Row Level Security on EVERY exposed table
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.wishlists enable row level security;

-- =========================================================
-- PROFILES POLICIES
-- =========================================================
create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- =========================================================
-- CATEGORIES POLICIES (public browsing of active categories)
-- =========================================================
create policy categories_select_active
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

-- =========================================================
-- PRODUCTS POLICIES (public browse + seller management)
-- =========================================================
create policy products_select_anon_active
  on public.products for select
  to anon
  using (is_active = true);

create policy products_select_authenticated
  on public.products for select
  to authenticated
  using (
    is_active = true
    or (select auth.uid()) = seller_id
  );

create policy products_insert_seller
  on public.products for insert
  to authenticated
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

create policy products_update_seller
  on public.products for update
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  )
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

create policy products_delete_seller
  on public.products for delete
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

-- =========================================================
-- CARTS POLICIES (customer private data)
-- =========================================================
create policy carts_select_own
  on public.carts for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy carts_insert_own
  on public.carts for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy carts_update_own
  on public.carts for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy carts_delete_own
  on public.carts for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- =========================================================
-- CART_ITEMS POLICIES (customer private data)
-- =========================================================
create policy cart_items_select_own
  on public.cart_items for select
  to authenticated
  using ((select private.is_cart_owner(cart_id)));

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

create policy cart_items_update_own
  on public.cart_items for update
  to authenticated
  using ((select private.is_cart_owner(cart_id)))
  with check ((select private.is_cart_owner(cart_id)));

create policy cart_items_delete_own
  on public.cart_items for delete
  to authenticated
  using ((select private.is_cart_owner(cart_id)));

-- =========================================================
-- ORDERS POLICIES (customer own + seller relevant orders)
-- =========================================================
create policy orders_select_customer_or_seller
  on public.orders for select
  to authenticated
  using (
    (select auth.uid()) = customer_id
    or (
      (select private.is_seller())
      and (select private.is_order_seller(id))
    )
  );

create policy orders_insert_customer
  on public.orders for insert
  to authenticated
  with check ((select auth.uid()) = customer_id);

-- =========================================================
-- ORDER_ITEMS POLICIES (customer own + seller fulfillment)
-- =========================================================
create policy order_items_select_customer_or_seller
  on public.order_items for select
  to authenticated
  using (
    (select private.is_order_customer(order_id))
    or (
      (select auth.uid()) = seller_id
      and (select private.is_seller())
    )
  );

create policy order_items_insert_customer
  on public.order_items for insert
  to authenticated
  with check (
    (select private.is_order_customer(order_id))
    and exists (
      select 1 from public.products p
      where p.id = order_items.product_id
        and p.seller_id = order_items.seller_id
        and p.is_active = true
    )
  );

create policy order_items_update_seller
  on public.order_items for update
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  )
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

-- =========================================================
-- WISHLISTS POLICIES (customer private data)
-- =========================================================
create policy wishlists_select_own
  on public.wishlists for select
  to authenticated
  using ((select auth.uid()) = user_id);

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

create policy wishlists_delete_own
  on public.wishlists for delete
  to authenticated
  using ((select auth.uid()) = user_id);
