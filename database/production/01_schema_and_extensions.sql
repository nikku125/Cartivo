-- Cartivo-Production Migration 01: Extensions, Schema, Tables, Constraints, Indexes, Triggers
-- Run FIRST in Supabase SQL Editor on a FRESH Cartivo-Production database.
-- Contains schema DDL only — ZERO development users, orders, payments, or sample products.

create extension if not exists pgcrypto;

-- Private schema for internal authorization & helper functions (never exposed via Data API)
create schema if not exists private;

-- Reusable updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- =========================================================
-- 1. PROFILES (extends auth.users with customer / seller / admin roles)
-- =========================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'customer'
    check (role in ('customer', 'seller', 'admin')),
  avatar_url text,
  phone text,
  gender text check (
    gender is null or gender in ('male', 'female', 'other', 'prefer_not_to_say')
  ),
  date_of_birth date,
  bio text,
  store_name text,
  store_slug text unique,
  store_description text,
  is_verified_seller boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- =========================================================
-- 2. CATEGORIES
-- =========================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  parent_id uuid references public.categories(id) on delete set null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_parent_id_idx on public.categories (parent_id);
create index if not exists categories_is_active_sort_idx on public.categories (is_active, sort_order);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- =========================================================
-- 3. PRODUCTS (every product linked to its seller in profiles)
-- =========================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  short_description text,
  description text,
  price numeric(12, 2) not null check (price >= 0),
  compare_at_price numeric(12, 2) check (compare_at_price is null or compare_at_price >= 0),
  currency text not null default 'USD',
  sku text unique,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  images jsonb not null default '[]'::jsonb,
  variants jsonb not null default '[]'::jsonb,
  specs jsonb not null default '{}'::jsonb,
  rating numeric(3, 2) not null default 0 check (rating >= 0 and rating <= 5),
  review_count integer not null default 0 check (review_count >= 0),
  is_featured boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_seller_id_idx on public.products (seller_id);
create index if not exists products_category_id_idx on public.products (category_id);
create index if not exists products_active_featured_idx on public.products (is_active, is_featured);
create index if not exists products_created_at_idx on public.products (created_at desc);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- =========================================================
-- 4. CARTS
-- =========================================================
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_carts_updated_at on public.carts;
create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

-- =========================================================
-- 5. CART_ITEMS
-- =========================================================
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  selected_variants jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cart_items_unique_variant unique (cart_id, product_id, selected_variants)
);

create index if not exists cart_items_cart_id_idx on public.cart_items (cart_id);
create index if not exists cart_items_product_id_idx on public.cart_items (product_id);

drop trigger if exists trg_cart_items_updated_at on public.cart_items;
create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

-- =========================================================
-- 6. PLATFORM COMMISSIONS (configurable, zero hardcoding)
-- =========================================================
create table if not exists public.platform_commissions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scope text not null default 'global'
    check (scope in ('global', 'category', 'seller')),
  category_id uuid references public.categories(id) on delete cascade,
  seller_id uuid references public.profiles(id) on delete cascade,
  commission_rate numeric(5, 2) not null
    check (commission_rate >= 0 and commission_rate <= 100),
  is_active boolean not null default true,
  effective_from timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_commissions_scope_target check (
    (scope = 'global' and category_id is null and seller_id is null) or
    (scope = 'category' and category_id is not null and seller_id is null) or
    (scope = 'seller' and seller_id is not null and category_id is null)
  )
);

create index if not exists platform_commissions_scope_active_idx
  on public.platform_commissions (scope, is_active, effective_from desc);
create index if not exists platform_commissions_category_id_idx
  on public.platform_commissions (category_id)
  where category_id is not null;
create index if not exists platform_commissions_seller_id_idx
  on public.platform_commissions (seller_id)
  where seller_id is not null;
create unique index if not exists platform_commissions_one_active_global_idx
  on public.platform_commissions (scope)
  where scope = 'global' and is_active = true;

drop trigger if exists trg_platform_commissions_updated_at on public.platform_commissions;
create trigger trg_platform_commissions_updated_at
  before update on public.platform_commissions
  for each row execute function public.set_updated_at();

-- =========================================================
-- 7. SELLER PAYMENT METHODS (UPI ID & masked Bank Accounts; NEVER PINs/OTPs)
-- =========================================================
create table if not exists public.seller_payment_methods (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  method_type text not null check (method_type in ('upi', 'bank_account')),
  label text,
  upi_id text check (
    upi_id is null
    or upi_id ~* '^[a-z0-9.\-_]{2,200}@[a-z]{2,64}$'
  ),
  account_holder_name text,
  bank_name text,
  account_number_last4 text check (
    account_number_last4 is null
    or account_number_last4 ~ '^[0-9]{4}$'
  ),
  account_number_encrypted text,
  ifsc_code text check (
    ifsc_code is null
    or ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$'
  ),
  razorpay_contact_id text,
  razorpay_fund_account_id text,
  is_default boolean not null default false,
  is_verified boolean not null default false,
  verified_at timestamptz,
  verified_by text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_payment_methods_required_fields check (
    (method_type = 'upi' and upi_id is not null and account_number_last4 is null and ifsc_code is null) or
    (method_type = 'bank_account' and account_holder_name is not null and bank_name is not null
      and account_number_last4 is not null and ifsc_code is not null and upi_id is null)
  )
);

create index if not exists seller_payment_methods_seller_id_idx
  on public.seller_payment_methods (seller_id, is_active);
create unique index if not exists seller_payment_methods_one_default_idx
  on public.seller_payment_methods (seller_id)
  where is_default = true and is_active = true;

drop trigger if exists trg_seller_payment_methods_updated_at on public.seller_payment_methods;
create trigger trg_seller_payment_methods_updated_at
  before update on public.seller_payment_methods
  for each row execute function public.set_updated_at();

-- =========================================================
-- 8. ORDERS
-- =========================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')),
  payment_method text not null default 'cod'
    check (payment_method in ('cod', 'card', 'upi')),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'cod_collected', 'failed', 'cancelled', 'refund_pending', 'refunded')),
  idempotency_key text unique,
  currency text not null default 'USD',
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  shipping_amount numeric(12, 2) not null default 0 check (shipping_amount >= 0),
  tax_amount numeric(12, 2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  shipping_name text not null,
  shipping_email text not null,
  shipping_phone text,
  shipping_address jsonb not null,
  notes text,
  paid_at timestamptz,
  cod_collected_at timestamptz,
  archived_at timestamptz,
  archived_by uuid references public.profiles(id) on delete set null,
  archive_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_customer_id_idx on public.orders (customer_id);
create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_payment_status_idx on public.orders (payment_status);
create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_archived_at_idx
  on public.orders (archived_at)
  where archived_at is not null;
create index if not exists orders_idempotency_key_idx
  on public.orders (idempotency_key)
  where idempotency_key is not null;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- =========================================================
-- 9. SELLER PAYOUTS (manual initially; Razorpay Route ready)
-- =========================================================
create table if not exists public.seller_payouts (
  id uuid primary key default gen_random_uuid(),
  payout_number text not null unique,
  seller_id uuid not null references public.profiles(id) on delete restrict,
  payment_method_id uuid references public.seller_payment_methods(id) on delete set null,
  payout_mode text not null default 'manual'
    check (payout_mode in ('manual', 'razorpay_route')),
  status text not null default 'requested'
    check (status in ('requested', 'processing', 'completed', 'failed', 'cancelled')),
  currency text not null default 'USD',
  amount numeric(12, 2) not null check (amount > 0),
  destination_snapshot jsonb not null default '{}'::jsonb,
  utr_number text unique,
  razorpay_payout_id text unique,
  razorpay_transfer_id text unique,
  idempotency_key text unique,
  notes text,
  failure_reason text,
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  completed_at timestamptz,
  verified_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_payouts_completed_requires_ref check (
    status <> 'completed'
    or (
      completed_at is not null
      and (
        nullif(trim(coalesce(utr_number, '')), '') is not null
        or nullif(trim(coalesce(razorpay_payout_id, '')), '') is not null
        or nullif(trim(coalesce(razorpay_transfer_id, '')), '') is not null
      )
    )
  )
);

create index if not exists seller_payouts_seller_id_idx
  on public.seller_payouts (seller_id, created_at desc);
create index if not exists seller_payouts_status_idx
  on public.seller_payouts (status);
create index if not exists seller_payouts_payment_method_id_idx
  on public.seller_payouts (payment_method_id)
  where payment_method_id is not null;

drop trigger if exists trg_seller_payouts_updated_at on public.seller_payouts;
create trigger trg_seller_payouts_updated_at
  before update on public.seller_payouts
  for each row execute function public.set_updated_at();

-- =========================================================
-- 10. ORDER_ITEMS (snapshots commission & seller earnings per item)
-- =========================================================
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  seller_id uuid not null references public.profiles(id) on delete restrict,
  product_name text not null,
  product_image text,
  selected_variants jsonb not null default '{}'::jsonb,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  commission_rule_id uuid references public.platform_commissions(id) on delete set null,
  commission_rate numeric(5, 2) not null default 0
    check (commission_rate >= 0 and commission_rate <= 100),
  commission_amount numeric(12, 2) not null default 0
    check (commission_amount >= 0),
  seller_earnings numeric(12, 2) not null default 0
    check (seller_earnings >= 0),
  earnings_status text not null default 'pending_payment'
    check (earnings_status in ('pending_payment', 'eligible', 'paid_out', 'void')),
  payout_id uuid references public.seller_payouts(id) on delete set null,
  fulfillment_status text not null default 'pending'
    check (fulfillment_status in ('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')),
  stock_restored_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_items_product_id_idx on public.order_items (product_id);
create index if not exists order_items_seller_id_idx on public.order_items (seller_id);
create index if not exists order_items_seller_status_idx on public.order_items (seller_id, fulfillment_status);
create index if not exists order_items_seller_earnings_status_idx on public.order_items (seller_id, earnings_status);
create index if not exists order_items_commission_rule_id_idx
  on public.order_items (commission_rule_id)
  where commission_rule_id is not null;
create index if not exists order_items_payout_id_idx
  on public.order_items (payout_id)
  where payout_id is not null;

drop trigger if exists trg_order_items_updated_at on public.order_items;
create trigger trg_order_items_updated_at
  before update on public.order_items
  for each row execute function public.set_updated_at();

-- =========================================================
-- 11. PAYMENTS (centralized Razorpay UPI + COD ledger)
-- =========================================================
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null check (provider in ('razorpay', 'cod')),
  payment_method text not null check (payment_method in ('upi', 'cod', 'card')),
  status text not null default 'created'
    check (status in ('created', 'pending', 'authorized', 'captured', 'failed', 'cancelled', 'refund_pending', 'refunded')),
  currency text not null default 'INR',
  amount numeric(12, 2) not null check (amount >= 0),
  amount_minor bigint not null check (amount_minor >= 0),
  order_currency text not null default 'USD',
  order_total_amount numeric(12, 2) not null check (order_total_amount >= 0),
  exchange_rate numeric(12, 4) not null default 1.0000 check (exchange_rate > 0),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  razorpay_event_id text unique,
  upi_vpa_masked text,
  failure_reason text,
  idempotency_key text unique,
  verified_at timestamptz,
  captured_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payments_order_id_idx on public.payments (order_id);
create index if not exists payments_customer_id_idx on public.payments (customer_id);
create index if not exists payments_status_idx on public.payments (status);
create index if not exists payments_created_at_idx on public.payments (created_at desc);

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- =========================================================
-- 12. WISHLISTS
-- =========================================================
create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint wishlists_unique_user_product unique (user_id, product_id)
);

create index if not exists wishlists_user_id_idx on public.wishlists (user_id);
create index if not exists wishlists_product_id_idx on public.wishlists (product_id);
