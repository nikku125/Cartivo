-- Cartivo E-Commerce Platform
-- Migration 010: Option 1 Centralized Payments, Configurable Commissions, Seller Earnings & Payouts
-- Security rules:
--   - All 4 new tables have RLS enabled with strict least-privilege grants.
--   - Browser roles (anon/authenticated) CANNOT write to platform_commissions, payments,
--     or mark payouts as completed.
--   - Never stores UPI PINs, OTPs, CVVs, or Razorpay secret keys.
--   - Bank account numbers are stored masked (last 4 + optional AES-256-GCM ciphertext).
--   - Uses TO authenticated / (select auth.uid()) — never deprecated auth.role().

-- =========================================================
-- 1. PLATFORM COMMISSIONS (configurable, zero hardcoding)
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

-- Ensure at most one active global commission rule
create unique index if not exists platform_commissions_one_active_global_idx
  on public.platform_commissions (scope)
  where scope = 'global' and is_active = true;

create trigger trg_platform_commissions_updated_at
  before update on public.platform_commissions
  for each row execute function public.set_updated_at();

-- Initial test configuration: 10% platform commission
insert into public.platform_commissions (name, scope, commission_rate, is_active, notes)
select 'Default Marketplace Commission (Test)', 'global', 10.00, true,
       'Initial test configuration. Seller earnings = line_total - (line_total * commission_rate / 100).'
where not exists (
  select 1 from public.platform_commissions where scope = 'global' and is_active = true
);

-- =========================================================
-- 2. SELLER PAYMENT METHODS (UPI ID & Bank Account payouts)
--    NOTE: NEVER store UPI PINs, OTPs, CVVs, or card numbers.
-- =========================================================
create table if not exists public.seller_payment_methods (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  method_type text not null check (method_type in ('upi', 'bank_account')),
  label text,
  -- UPI details (VPA only — never PIN/OTP)
  upi_id text check (
    upi_id is null
    or upi_id ~* '^[a-z0-9.\-_]{2,200}@[a-z]{2,64}$'
  ),
  -- Bank details (last 4 + masked display + optional server-encrypted ciphertext)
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
  -- Razorpay Route readiness (optional linked account / fund account IDs)
  razorpay_contact_id text,
  razorpay_fund_account_id text,
  is_default boolean not null default false,
  is_verified boolean not null default false,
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

create trigger trg_seller_payment_methods_updated_at
  before update on public.seller_payment_methods
  for each row execute function public.set_updated_at();

-- =========================================================
-- 3. PAYMENTS (centralized customer payments — Razorpay UPI & COD)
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
  -- Razorpay identifiers (unique where present to prevent duplicate payments)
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

create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- =========================================================
-- 4. SELLER PAYOUTS (manual initially, Razorpay Route ready)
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
  -- Immutable snapshot of destination (masked — never sensitive secrets)
  destination_snapshot jsonb not null default '{}'::jsonb,
  -- Verification / settlement references (required before status can become 'completed')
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

create trigger trg_seller_payouts_updated_at
  before update on public.seller_payouts
  for each row execute function public.set_updated_at();

-- =========================================================
-- 5. EXTEND ORDERS & ORDER_ITEMS
-- =========================================================
alter table public.orders
  add column if not exists payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'cod_collected', 'failed', 'cancelled', 'refund_pending', 'refunded')),
  add column if not exists paid_at timestamptz,
  add column if not exists cod_collected_at timestamptz;

create index if not exists orders_payment_status_idx on public.orders (payment_status);

alter table public.order_items
  add column if not exists commission_rule_id uuid references public.platform_commissions(id) on delete set null,
  add column if not exists commission_rate numeric(5, 2) not null default 0
    check (commission_rate >= 0 and commission_rate <= 100),
  add column if not exists commission_amount numeric(12, 2) not null default 0
    check (commission_amount >= 0),
  add column if not exists seller_earnings numeric(12, 2) not null default 0
    check (seller_earnings >= 0),
  add column if not exists earnings_status text not null default 'pending_payment'
    check (earnings_status in ('pending_payment', 'eligible', 'paid_out', 'void')),
  add column if not exists payout_id uuid references public.seller_payouts(id) on delete set null;

create index if not exists order_items_seller_earnings_status_idx
  on public.order_items (seller_id, earnings_status);
create index if not exists order_items_commission_rule_id_idx
  on public.order_items (commission_rule_id)
  where commission_rule_id is not null;
create index if not exists order_items_payout_id_idx
  on public.order_items (payout_id)
  where payout_id is not null;

-- Backfill existing order_items using the active global commission rate (read dynamically, not hardcoded)
do $$
declare
  v_rule_id uuid;
  v_rate numeric(5, 2);
begin
  select id, commission_rate
    into v_rule_id, v_rate
  from public.platform_commissions
  where scope = 'global' and is_active = true
  order by effective_from desc
  limit 1;

  if v_rule_id is not null then
    update public.order_items
      set commission_rule_id = v_rule_id,
          commission_rate = v_rate,
          commission_amount = round(line_total * v_rate / 100.0, 2),
          seller_earnings = line_total - round(line_total * v_rate / 100.0, 2),
          earnings_status = case
            when fulfillment_status in ('cancelled', 'refunded') then 'void'
            else 'pending_payment'
          end
    where commission_rule_id is null;
  end if;
end;
$$;

-- =========================================================
-- 6. RLS & LEAST-PRIVILEGE GRANTS FOR NEW TABLES
-- =========================================================
revoke all on table
  public.platform_commissions,
  public.seller_payment_methods,
  public.payments,
  public.seller_payouts
from public, anon, authenticated;

-- platform_commissions: authenticated users can read active rates (read-only)
grant select on table public.platform_commissions to authenticated;

-- seller_payment_methods: sellers manage their own payout destinations (never privileged verification columns)
grant select, insert, delete on table public.seller_payment_methods to authenticated;
grant update (label, upi_id, account_holder_name, bank_name, account_number_last4, account_number_encrypted, ifsc_code, is_default, is_active)
  on table public.seller_payment_methods to authenticated;

-- payments: customers read their own order payments ONLY (writes strictly via service_role / server RPC)
grant select on table public.payments to authenticated;

-- seller_payouts: sellers read their own payouts ONLY (creation via request_seller_payout RPC; completion via service_role)
grant select on table public.seller_payouts to authenticated;

alter table public.platform_commissions enable row level security;
alter table public.seller_payment_methods enable row level security;
alter table public.payments enable row level security;
alter table public.seller_payouts enable row level security;

-- platform_commissions policies
create policy platform_commissions_select_active
  on public.platform_commissions for select
  to authenticated
  using (is_active = true);

-- seller_payment_methods policies
create policy seller_payment_methods_select_own
  on public.seller_payment_methods for select
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

create policy seller_payment_methods_insert_own
  on public.seller_payment_methods for insert
  to authenticated
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
    and is_verified = false
  );

create policy seller_payment_methods_update_own
  on public.seller_payment_methods for update
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  )
  with check (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

create policy seller_payment_methods_delete_own
  on public.seller_payment_methods for delete
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

-- payments policies (read-only to owning customer; zero client writes)
create policy payments_select_customer_own
  on public.payments for select
  to authenticated
  using ((select auth.uid()) = customer_id);

-- seller_payouts policies (read-only to owning seller; zero direct client writes)
create policy seller_payouts_select_seller_own
  on public.seller_payouts for select
  to authenticated
  using (
    (select auth.uid()) = seller_id
    and (select private.is_seller())
  );

-- =========================================================
-- 7. COMMISSION LOOKUP HELPER (private schema)
--    Priority: seller override > category override > global default
-- =========================================================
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

revoke execute on function private.resolve_commission_rule(uuid, uuid) from public, anon, authenticated;

-- =========================================================
-- 8. UPGRADED place_order RPC (supports COD + Razorpay UPI, dynamic commission)
-- =========================================================
drop function if exists public.place_order(jsonb, text, text, text, jsonb, text, boolean, text, text);

create or replace function public.place_order(
  p_items jsonb,
  p_shipping_name text,
  p_shipping_email text,
  p_shipping_phone text,
  p_shipping_address jsonb,
  p_promo_code text default null,
  p_clear_cart boolean default true,
  p_payment_method text default 'cod',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_existing record;
  v_payment_method text;
  v_idem_key text;
  v_item record;
  v_product record;
  v_rule record;
  v_commission_rate numeric(5, 2);
  v_commission_amount numeric(12, 2);
  v_seller_earnings numeric(12, 2);
  v_line_total numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := 0;
  v_shipping numeric(12, 2) := 0;
  v_fee numeric(12, 2) := 1.00;
  v_total numeric(12, 2) := 0;
  v_order_status text;
  v_item_status text;
  v_order_id uuid;
  v_order_number text;
  v_cover_image text;
  v_cart_id uuid;
  v_prepared_items jsonb := '[]'::jsonb;
  v_created_at timestamptz;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required to place an order.' using errcode = '28000';
  end if;

  -- Idempotency check: prevent duplicate order submissions & double stock deduction
  v_idem_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_idem_key is not null then
    select o.id, o.order_number, o.status, o.payment_method, o.payment_status,
           o.currency, o.subtotal, o.discount_amount, o.shipping_amount, o.tax_amount,
           o.total_amount, o.created_at
      into v_existing
    from public.orders o
    where o.idempotency_key = v_idem_key
      and o.customer_id = v_user_id;

    if found then
      return jsonb_build_object(
        'id', v_existing.id,
        'order_number', v_existing.order_number,
        'status', v_existing.status,
        'payment_method', v_existing.payment_method,
        'payment_status', v_existing.payment_status,
        'currency', v_existing.currency,
        'subtotal', v_existing.subtotal,
        'discount_amount', v_existing.discount_amount,
        'shipping_amount', v_existing.shipping_amount,
        'tax_amount', v_existing.tax_amount,
        'total_amount', v_existing.total_amount,
        'created_at', v_existing.created_at,
        'duplicate', true
      );
    end if;
  end if;

  -- Support COD and UPI (via Razorpay) strictly on the server
  v_payment_method := lower(trim(coalesce(p_payment_method, 'cod')));
  if v_payment_method not in ('cod', 'upi') then
    raise exception 'Only UPI (Razorpay) and Cash on Delivery (COD) are currently supported.' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your order must contain at least one product.' using errcode = '22023';
  end if;

  if nullif(trim(coalesce(p_shipping_name, '')), '') is null then
    raise exception 'Customer name is required.' using errcode = '22023';
  end if;

  if nullif(trim(coalesce(p_shipping_phone, '')), '') is null then
    raise exception 'Phone number is required.' using errcode = '22023';
  end if;

  if nullif(trim(coalesce(p_shipping_email, '')), '') is null then
    raise exception 'Delivery email is required.' using errcode = '22023';
  end if;

  -- For UPI online payments, order starts as 'pending' until server verifies Razorpay signature/webhook!
  v_order_status := case when v_payment_method = 'upi' then 'pending' else 'processing' end;
  v_item_status := v_order_status;

  -- Aggregate requested quantities per product & lock in deterministic UUID order (prevents deadlocks)
  for v_item in
    select
      (elem ->> 'product_id')::uuid as product_id,
      sum(coalesce((elem ->> 'quantity')::integer, 0))::integer as total_qty,
      (array_agg(coalesce(elem -> 'selected_variants', '{}'::jsonb)))[1] as selected_variants
    from jsonb_array_elements(p_items) as elem
    group by (elem ->> 'product_id')::uuid
    order by (elem ->> 'product_id')::uuid
  loop
    if v_item.total_qty <= 0 then
      raise exception 'Invalid quantity requested.' using errcode = '22023';
    end if;

    select p.id, p.seller_id, p.category_id, p.name, p.price, p.stock_quantity, p.images, p.is_active
      into v_product
    from public.products p
    where p.id = v_item.product_id
    for update;

    if not found or not v_product.is_active then
      raise exception 'One or more products are no longer available.' using errcode = 'P0001';
    end if;

    if v_product.stock_quantity < v_item.total_qty then
      raise exception 'Insufficient stock for "%". Only % left.', v_product.name, v_product.stock_quantity using errcode = 'P0001';
    end if;

    update public.products
      set stock_quantity = stock_quantity - v_item.total_qty
    where id = v_product.id;

    -- Resolve configurable commission dynamically from platform_commissions table
    select rule_id, rate into v_rule
    from private.resolve_commission_rule(v_product.seller_id, v_product.category_id);

    if not found then
      raise exception 'Platform commission configuration is missing. Please contact support.' using errcode = 'P0001';
    end if;

    v_line_total := round(v_product.price * v_item.total_qty, 2);
    v_commission_rate := v_rule.rate;
    v_commission_amount := round(v_line_total * v_commission_rate / 100.0, 2);
    v_seller_earnings := v_line_total - v_commission_amount;

    v_cover_image := case
      when jsonb_typeof(v_product.images) = 'array' and jsonb_array_length(v_product.images) > 0
      then v_product.images ->> 0
      else null
    end;

    v_subtotal := v_subtotal + v_line_total;

    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'seller_id', v_product.seller_id,
        'product_name', v_product.name,
        'product_image', v_cover_image,
        'selected_variants', coalesce(v_item.selected_variants, '{}'::jsonb),
        'quantity', v_item.total_qty,
        'unit_price', v_product.price,
        'line_total', v_line_total,
        'commission_rule_id', v_rule.rule_id,
        'commission_rate', v_commission_rate,
        'commission_amount', v_commission_amount,
        'seller_earnings', v_seller_earnings
      )
    );
  end loop;

  if upper(trim(coalesce(p_promo_code, ''))) = 'CARTIVO10' then
    v_discount := round(v_subtotal * 0.10, 2);
  end if;

  v_shipping := case when v_subtotal >= 150 then 0.00 else 9.00 end;
  v_total := greatest(0, v_subtotal - v_discount) + v_shipping + v_fee;
  v_order_number := 'CTV-' || to_char(now(), 'YYYY') || '-' || lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');

  insert into public.orders (
    order_number,
    customer_id,
    status,
    payment_method,
    payment_status,
    idempotency_key,
    currency,
    subtotal,
    discount_amount,
    shipping_amount,
    tax_amount,
    total_amount,
    shipping_name,
    shipping_email,
    shipping_phone,
    shipping_address
  )
  values (
    v_order_number,
    v_user_id,
    v_order_status,
    v_payment_method,
    'pending',
    v_idem_key,
    'USD',
    v_subtotal,
    v_discount,
    v_shipping,
    v_fee,
    v_total,
    trim(p_shipping_name),
    trim(p_shipping_email),
    trim(p_shipping_phone),
    coalesce(p_shipping_address, '{}'::jsonb)
  )
  returning id, created_at into v_order_id, v_created_at;

  insert into public.order_items (
    order_id,
    product_id,
    seller_id,
    product_name,
    product_image,
    selected_variants,
    quantity,
    unit_price,
    line_total,
    commission_rule_id,
    commission_rate,
    commission_amount,
    seller_earnings,
    earnings_status,
    fulfillment_status
  )
  select
    v_order_id,
    (elem ->> 'product_id')::uuid,
    (elem ->> 'seller_id')::uuid,
    elem ->> 'product_name',
    elem ->> 'product_image',
    coalesce(elem -> 'selected_variants', '{}'::jsonb),
    (elem ->> 'quantity')::integer,
    (elem ->> 'unit_price')::numeric(12, 2),
    (elem ->> 'line_total')::numeric(12, 2),
    (elem ->> 'commission_rule_id')::uuid,
    (elem ->> 'commission_rate')::numeric(5, 2),
    (elem ->> 'commission_amount')::numeric(12, 2),
    (elem ->> 'seller_earnings')::numeric(12, 2),
    'pending_payment',
    v_item_status
  from jsonb_array_elements(v_prepared_items) as elem;

  -- Record initial payment ledger entry (never marked paid here!)
  insert into public.payments (
    order_id,
    customer_id,
    provider,
    payment_method,
    status,
    currency,
    amount,
    amount_minor,
    order_currency,
    order_total_amount,
    exchange_rate,
    idempotency_key
  )
  values (
    v_order_id,
    v_user_id,
    case when v_payment_method = 'upi' then 'razorpay' else 'cod' end,
    v_payment_method,
    case when v_payment_method = 'upi' then 'created' else 'pending' end,
    case when v_payment_method = 'upi' then 'INR' else 'USD' end,
    v_total,
    round(v_total * 100)::bigint,
    'USD',
    v_total,
    1.0000,
    case when v_idem_key is not null then 'pay-' || v_idem_key else null end
  );

  -- Only clear cart immediately for COD; for UPI, clear cart after verified payment!
  if p_clear_cart and v_payment_method = 'cod' then
    select c.id into v_cart_id from public.carts c where c.user_id = v_user_id;
    if v_cart_id is not null then
      delete from public.cart_items where cart_id = v_cart_id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'status', v_order_status,
    'payment_method', v_payment_method,
    'payment_status', 'pending',
    'currency', 'USD',
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'shipping_amount', v_shipping,
    'tax_amount', v_fee,
    'total_amount', v_total,
    'created_at', v_created_at,
    'duplicate', false
  );
end;
$$;

revoke all on function public.place_order(jsonb, text, text, text, jsonb, text, boolean, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, jsonb, text, boolean, text, text) to authenticated;

-- =========================================================
-- 9. UPGRADED cancel_order RPC (handles earnings void + paid refund_pending)
-- =========================================================
create or replace function public.cancel_order(
  p_order_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_order record;
  v_item record;
  v_reason_text text;
  v_next_payment_status text;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required to cancel an order.' using errcode = '28000';
  end if;

  select o.id, o.order_number, o.customer_id, o.status, o.payment_status, o.notes
    into v_order
  from public.orders o
  where o.id = p_order_id
    and o.customer_id = v_user_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if v_order.status not in ('pending', 'processing') then
    raise exception 'Orders that are already % cannot be cancelled.', v_order.status using errcode = 'P0001';
  end if;

  v_reason_text := nullif(trim(coalesce(p_reason, '')), '');

  -- Restore stock for every product linked to this order (deterministic lock order)
  for v_item in
    select oi.product_id, oi.quantity
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.product_id is not null
    order by oi.product_id
  loop
    update public.products
      set stock_quantity = stock_quantity + v_item.quantity
    where id = v_item.product_id;
  end loop;

  update public.order_items
    set fulfillment_status = 'cancelled',
        earnings_status = 'void'
  where order_id = v_order.id;

  v_next_payment_status := case
    when v_order.payment_status in ('paid', 'cod_collected') then 'refund_pending'
    else 'cancelled'
  end;

  update public.payments
    set status = case
      when status = 'captured' then 'refund_pending'
      when status in ('created', 'pending', 'authorized') then 'cancelled'
      else status
    end
  where order_id = v_order.id;

  update public.orders
    set status = 'cancelled',
        payment_status = v_next_payment_status,
        notes = case
          when v_reason_text is not null
          then coalesce(notes || E'\n', '') || 'Cancelled by customer: ' || v_reason_text
          else coalesce(notes || E'\n', '') || 'Cancelled by customer'
        end
  where id = v_order.id;

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'cancelled',
    'payment_status', v_next_payment_status
  );
end;
$$;

revoke all on function public.cancel_order(uuid, text) from public, anon;
grant execute on function public.cancel_order(uuid, text) to authenticated;

-- =========================================================
-- 10. SELLER PAYOUT SUMMARY & REQUEST RPCs (authenticated sellers)
-- =========================================================
create or replace function public.get_seller_payout_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_seller_id uuid;
  v_gross_sales numeric(12, 2) := 0;
  v_total_commission numeric(12, 2) := 0;
  v_total_earnings numeric(12, 2) := 0;
  v_cod_pending numeric(12, 2) := 0;
  v_online_pending numeric(12, 2) := 0;
  v_pending_payouts numeric(12, 2) := 0;
  v_completed_payouts numeric(12, 2) := 0;
  v_available_balance numeric(12, 2) := 0;
  v_commission_rate numeric(5, 2) := 10.00;
begin
  v_seller_id := (select auth.uid());
  if v_seller_id is null or not (select private.is_seller()) then
    raise exception 'Seller access required.' using errcode = '42501';
  end if;

  -- Active commission rate for this seller (seller override > global)
  select rate into v_commission_rate
  from private.resolve_commission_rule(v_seller_id, null);

  select
    coalesce(sum(oi.line_total) filter (where oi.fulfillment_status not in ('cancelled', 'refunded')), 0),
    coalesce(sum(oi.commission_amount) filter (where oi.fulfillment_status not in ('cancelled', 'refunded')), 0),
    coalesce(sum(oi.seller_earnings) filter (where oi.earnings_status in ('eligible', 'paid_out')), 0),
    coalesce(sum(oi.seller_earnings) filter (where oi.earnings_status = 'pending_payment' and o.payment_method = 'cod' and oi.fulfillment_status not in ('cancelled', 'refunded')), 0),
    coalesce(sum(oi.seller_earnings) filter (where oi.earnings_status = 'pending_payment' and o.payment_method <> 'cod' and oi.fulfillment_status not in ('cancelled', 'refunded')), 0)
  into v_gross_sales, v_total_commission, v_total_earnings, v_cod_pending, v_online_pending
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where oi.seller_id = v_seller_id;

  select
    coalesce(sum(sp.amount) filter (where sp.status in ('requested', 'processing')), 0),
    coalesce(sum(sp.amount) filter (where sp.status = 'completed'), 0)
  into v_pending_payouts, v_completed_payouts
  from public.seller_payouts sp
  where sp.seller_id = v_seller_id;

  v_available_balance := greatest(0, v_total_earnings - v_pending_payouts - v_completed_payouts);

  return jsonb_build_object(
    'gross_sales', v_gross_sales,
    'total_commission', v_total_commission,
    'total_earnings', v_total_earnings,
    'cod_pending_amount', v_cod_pending,
    'online_pending_amount', v_online_pending,
    'pending_payouts', v_pending_payouts,
    'completed_payouts', v_completed_payouts,
    'available_balance', v_available_balance,
    'active_commission_rate', coalesce(v_commission_rate, 0)
  );
end;
$$;

revoke all on function public.get_seller_payout_summary() from public, anon;
grant execute on function public.get_seller_payout_summary() to authenticated;

create or replace function public.request_seller_payout(
  p_payment_method_id uuid,
  p_amount numeric(12, 2),
  p_idempotency_key text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller_id uuid;
  v_idem_key text;
  v_existing record;
  v_method record;
  v_total_earnings numeric(12, 2) := 0;
  v_reserved numeric(12, 2) := 0;
  v_available numeric(12, 2) := 0;
  v_payout_id uuid;
  v_payout_number text;
  v_snapshot jsonb;
  v_req_amount numeric(12, 2);
begin
  v_seller_id := (select auth.uid());
  if v_seller_id is null or not (select private.is_seller()) then
    raise exception 'Seller access required.' using errcode = '42501';
  end if;

  -- Serialize concurrent payout requests for this seller
  perform 1 from public.profiles where id = v_seller_id for update;

  v_idem_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_idem_key is not null then
    select sp.id, sp.payout_number, sp.status, sp.amount, sp.created_at
      into v_existing
    from public.seller_payouts sp
    where sp.idempotency_key = v_idem_key
      and sp.seller_id = v_seller_id;

    if found then
      return jsonb_build_object(
        'id', v_existing.id,
        'payout_number', v_existing.payout_number,
        'status', v_existing.status,
        'amount', v_existing.amount,
        'created_at', v_existing.created_at,
        'duplicate', true
      );
    end if;
  end if;

  v_req_amount := round(coalesce(p_amount, 0), 2);
  if v_req_amount <= 0 then
    raise exception 'Payout amount must be greater than zero.' using errcode = '22023';
  end if;

  select * into v_method
  from public.seller_payment_methods spm
  where spm.id = p_payment_method_id
    and spm.seller_id = v_seller_id
    and spm.is_active = true;

  if not found then
    raise exception 'Selected payout method not found or inactive.' using errcode = 'P0002';
  end if;

  -- Recompute strictly from verified/eligible earnings ONLY (excludes pending COD & unpaid orders!)
  select coalesce(sum(oi.seller_earnings), 0)
    into v_total_earnings
  from public.order_items oi
  where oi.seller_id = v_seller_id
    and oi.earnings_status in ('eligible', 'paid_out');

  select coalesce(sum(sp.amount), 0)
    into v_reserved
  from public.seller_payouts sp
  where sp.seller_id = v_seller_id
    and sp.status in ('requested', 'processing', 'completed');

  v_available := greatest(0, v_total_earnings - v_reserved);

  if v_req_amount > v_available then
    raise exception 'Requested amount exceeds your available verified balance (%).', v_available using errcode = 'P0001';
  end if;

  v_snapshot := case
    when v_method.method_type = 'upi' then
      jsonb_build_object(
        'method_type', 'upi',
        'label', v_method.label,
        'upi_id', v_method.upi_id
      )
    else
      jsonb_build_object(
        'method_type', 'bank_account',
        'label', v_method.label,
        'account_holder_name', v_method.account_holder_name,
        'bank_name', v_method.bank_name,
        'account_number_last4', v_method.account_number_last4,
        'ifsc_code', v_method.ifsc_code
      )
  end;

  v_payout_number := 'PAY-' || to_char(now(), 'YYYY') || '-' || lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');

  insert into public.seller_payouts (
    payout_number,
    seller_id,
    payment_method_id,
    payout_mode,
    status,
    currency,
    amount,
    destination_snapshot,
    idempotency_key,
    notes
  )
  values (
    v_payout_number,
    v_seller_id,
    v_method.id,
    'manual',
    'requested',
    'USD',
    v_req_amount,
    v_snapshot,
    v_idem_key,
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_payout_id;

  return jsonb_build_object(
    'id', v_payout_id,
    'payout_number', v_payout_number,
    'status', 'requested',
    'amount', v_req_amount,
    'duplicate', false
  );
end;
$$;

revoke all on function public.request_seller_payout(uuid, numeric, text, text) from public, anon;
grant execute on function public.request_seller_payout(uuid, numeric, text, text) to authenticated;

-- =========================================================
-- 11. SERVER-ONLY SETTLEMENT & VERIFICATION RPCs (service_role ONLY)
--     NEVER callable by browser/anon/authenticated users!
-- =========================================================
create or replace function public.attach_razorpay_order(
  p_order_id uuid,
  p_razorpay_order_id text,
  p_amount_minor bigint,
  p_currency text,
  p_exchange_rate numeric(12, 4)
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment record;
begin
  select p.* into v_payment
  from public.payments p
  where p.order_id = p_order_id
    and p.provider = 'razorpay'
  order by p.created_at desc
  limit 1
  for update;

  if not found then
    raise exception 'Razorpay payment record not found for order.' using errcode = 'P0002';
  end if;

  if v_payment.status = 'captured' then
    raise exception 'Order is already paid.' using errcode = 'P0001';
  end if;

  update public.payments
    set razorpay_order_id = p_razorpay_order_id,
        currency = upper(trim(coalesce(p_currency, 'INR'))),
        amount = round(p_amount_minor / 100.0, 2),
        amount_minor = p_amount_minor,
        exchange_rate = greatest(0.0001, coalesce(p_exchange_rate, 1.0000)),
        status = 'pending'
  where id = v_payment.id;

  return jsonb_build_object(
    'payment_id', v_payment.id,
    'razorpay_order_id', p_razorpay_order_id,
    'amount_minor', p_amount_minor,
    'currency', upper(trim(coalesce(p_currency, 'INR')))
  );
end;
$$;

revoke all on function public.attach_razorpay_order(uuid, text, bigint, text, numeric) from public, anon, authenticated;
grant execute on function public.attach_razorpay_order(uuid, text, bigint, text, numeric) to service_role;

create or replace function public.mark_order_payment_verified(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_paid_amount_minor bigint,
  p_currency text,
  p_upi_vpa_masked text default null,
  p_event_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment record;
  v_order record;
  v_cart_id uuid;
begin
  select p.* into v_payment
  from public.payments p
  where p.razorpay_order_id = p_razorpay_order_id
  for update;

  if not found then
    raise exception 'Payment record not found for Razorpay order %.', p_razorpay_order_id using errcode = 'P0002';
  end if;

  -- Idempotency: already captured with this same payment ID -> return cleanly
  if v_payment.status = 'captured' then
    return jsonb_build_object(
      'order_id', v_payment.order_id,
      'payment_id', v_payment.id,
      'status', 'paid',
      'duplicate', true
    );
  end if;

  -- Guard against amount/currency mismatch (never trust client-submitted amount!)
  if p_paid_amount_minor is not null and p_paid_amount_minor <> v_payment.amount_minor then
    raise exception 'Payment amount mismatch. Expected %, received %.', v_payment.amount_minor, p_paid_amount_minor using errcode = 'P0001';
  end if;

  if p_currency is not null and upper(trim(p_currency)) <> upper(v_payment.currency) then
    raise exception 'Payment currency mismatch.' using errcode = 'P0001';
  end if;

  select o.* into v_order
  from public.orders o
  where o.id = v_payment.order_id
  for update;

  update public.payments
    set razorpay_payment_id = p_razorpay_payment_id,
        razorpay_event_id = coalesce(nullif(trim(coalesce(p_event_id, '')), ''), razorpay_event_id),
        upi_vpa_masked = coalesce(nullif(trim(coalesce(p_upi_vpa_masked, '')), ''), upi_vpa_masked),
        status = 'captured',
        verified_at = now(),
        captured_at = now(),
        failure_reason = null,
        metadata = coalesce(metadata, '{}'::jsonb) || coalesce(p_metadata, '{}'::jsonb)
  where id = v_payment.id;

  update public.orders
    set payment_status = case when status = 'cancelled' then 'refund_pending' else 'paid' end,
        status = case when status = 'pending' then 'processing' else status end,
        paid_at = now()
  where id = v_order.id;

  update public.order_items
    set fulfillment_status = case when fulfillment_status = 'pending' then 'processing' else fulfillment_status end,
        earnings_status = case when fulfillment_status in ('cancelled', 'refunded') then 'void' else 'eligible' end
  where order_id = v_order.id;

  -- Clear customer cart once payment is verified
  select c.id into v_cart_id from public.carts c where c.user_id = v_order.customer_id;
  if v_cart_id is not null then
    delete from public.cart_items where cart_id = v_cart_id;
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_id', v_payment.id,
    'razorpay_payment_id', p_razorpay_payment_id,
    'status', 'paid',
    'duplicate', false
  );
end;
$$;

revoke all on function public.mark_order_payment_verified(text, text, bigint, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.mark_order_payment_verified(text, text, bigint, text, text, text, jsonb) to service_role;

create or replace function public.mark_order_payment_failed(
  p_razorpay_order_id text,
  p_reason text default null,
  p_event_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment record;
begin
  select p.* into v_payment
  from public.payments p
  where p.razorpay_order_id = p_razorpay_order_id
  for update;

  if not found then
    return jsonb_build_object('updated', false, 'reason', 'not_found');
  end if;

  -- Never overwrite an already captured payment!
  if v_payment.status = 'captured' then
    return jsonb_build_object('updated', false, 'reason', 'already_captured');
  end if;

  update public.payments
    set status = 'failed',
        failure_reason = left(coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Payment failed'), 500),
        razorpay_event_id = coalesce(nullif(trim(coalesce(p_event_id, '')), ''), razorpay_event_id)
  where id = v_payment.id;

  update public.orders
    set payment_status = case when payment_status = 'paid' then payment_status else 'failed' end
  where id = v_payment.order_id;

  return jsonb_build_object('updated', true, 'order_id', v_payment.order_id);
end;
$$;

revoke all on function public.mark_order_payment_failed(text, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_payment_failed(text, text, text) to service_role;

create or replace function public.mark_cod_order_collected(
  p_order_id uuid,
  p_verified_by text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
    and o.payment_method = 'cod'
  for update;

  if not found then
    raise exception 'COD order not found.' using errcode = 'P0002';
  end if;

  if v_order.status in ('cancelled', 'refunded') then
    raise exception 'Cannot collect COD on a % order.', v_order.status using errcode = 'P0001';
  end if;

  if v_order.payment_status = 'cod_collected' then
    return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', true);
  end if;

  update public.orders
    set payment_status = 'cod_collected',
        cod_collected_at = now(),
        paid_at = now()
  where id = v_order.id;

  update public.payments
    set status = 'captured',
        verified_at = now(),
        captured_at = now(),
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('cod_verified_by', p_verified_by)
  where order_id = v_order.id and provider = 'cod';

  update public.order_items
    set earnings_status = 'eligible'
  where order_id = v_order.id
    and fulfillment_status not in ('cancelled', 'refunded');

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', false);
end;
$$;

revoke all on function public.mark_cod_order_collected(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_cod_order_collected(uuid, text) to service_role;

create or replace function public.update_seller_payout_status(
  p_payout_id uuid,
  p_next_status text,
  p_utr_number text default null,
  p_razorpay_payout_id text default null,
  p_failure_reason text default null,
  p_verified_by text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payout record;
  v_status text;
  v_utr text;
  v_rzp text;
begin
  v_status := lower(trim(coalesce(p_next_status, '')));
  if v_status not in ('processing', 'completed', 'failed', 'cancelled') then
    raise exception 'Invalid payout status transition target.' using errcode = '22023';
  end if;

  select * into v_payout
  from public.seller_payouts
  where id = p_payout_id
  for update;

  if not found then
    raise exception 'Payout record not found.' using errcode = 'P0002';
  end if;

  if v_payout.status in ('completed', 'failed', 'cancelled') then
    raise exception 'Payout is already finalized with status %.', v_payout.status using errcode = 'P0001';
  end if;

  v_utr := nullif(trim(coalesce(p_utr_number, '')), '');
  v_rzp := nullif(trim(coalesce(p_razorpay_payout_id, '')), '');

  if v_status = 'completed' and v_utr is null and v_rzp is null then
    raise exception 'UTR number or Razorpay payout ID is required to mark payout as completed.' using errcode = '22023';
  end if;

  update public.seller_payouts
    set status = v_status,
        utr_number = coalesce(v_utr, utr_number),
        razorpay_payout_id = coalesce(v_rzp, razorpay_payout_id),
        failure_reason = case when v_status = 'failed' then nullif(trim(coalesce(p_failure_reason, '')), '') else failure_reason end,
        processed_at = case when v_status in ('processing', 'completed') then coalesce(processed_at, now()) else processed_at end,
        completed_at = case when v_status = 'completed' then now() else completed_at end,
        verified_by = case when v_status = 'completed' then p_verified_by else verified_by end
  where id = v_payout.id;

  return jsonb_build_object(
    'id', v_payout.id,
    'payout_number', v_payout.payout_number,
    'status', v_status
  );
end;
$$;

revoke all on function public.update_seller_payout_status(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.update_seller_payout_status(uuid, text, text, text, text, text) to service_role;
