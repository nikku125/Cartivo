-- Cartivo E-Commerce Platform
-- Migration 006:
--   1. Atomic server-validated order placement RPC (`public.place_order`)
--   2. Revoke direct client INSERT on orders/order_items so prices & stock can never be tampered with
--   3. Safe public seller storefront lookup (`public.get_public_sellers`) exposing ONLY non-sensitive fields

-- Safe public storefront directory (exposes ZERO emails, phones, or private profile columns)
create or replace function public.get_public_sellers()
returns table (
  id uuid,
  store_name text,
  store_slug text,
  store_description text,
  is_verified_seller boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    coalesce(nullif(trim(p.store_name), ''), 'Cartivo Seller') as store_name,
    coalesce(p.store_slug, left(p.id::text, 8)) as store_slug,
    p.store_description,
    p.is_verified_seller,
    p.created_at
  from public.profiles p
  where p.role = 'seller'
  order by p.is_verified_seller desc, p.created_at desc;
$$;

revoke all on function public.get_public_sellers() from public;
grant execute on function public.get_public_sellers() to anon, authenticated;

-- Atomic transactional order placement function (ignores any client-supplied prices!)
create or replace function public.place_order(
  p_items jsonb,
  p_shipping_name text,
  p_shipping_email text,
  p_shipping_phone text,
  p_shipping_address jsonb,
  p_promo_code text default null,
  p_clear_cart boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_variants jsonb;
  v_product record;
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := 0;
  v_shipping numeric(12, 2) := 0;
  v_fee numeric(12, 2) := 1.00;
  v_total numeric(12, 2) := 0;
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

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your order must contain at least one product.' using errcode = '22023';
  end if;

  if nullif(trim(coalesce(p_shipping_name, '')), '') is null then
    raise exception 'Recipient name is required.' using errcode = '22023';
  end if;

  if nullif(trim(coalesce(p_shipping_email, '')), '') is null then
    raise exception 'Delivery email is required.' using errcode = '22023';
  end if;

  -- Lock products, validate active status + stock, and compute authoritative totals
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_qty := coalesce((v_item ->> 'quantity')::integer, 0);
    v_variants := coalesce(v_item -> 'selected_variants', '{}'::jsonb);

    if v_qty <= 0 then
      raise exception 'Invalid quantity requested.' using errcode = '22023';
    end if;

    select p.id, p.seller_id, p.name, p.price, p.stock_quantity, p.images, p.is_active
      into v_product
    from public.products p
    where p.id = v_product_id
    for update;

    if not found or not v_product.is_active then
      raise exception 'One or more products are no longer available.' using errcode = 'P0001';
    end if;

    if v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for "%". Only % left.', v_product.name, v_product.stock_quantity using errcode = 'P0001';
    end if;

    -- Atomically decrement stock
    update public.products
      set stock_quantity = stock_quantity - v_qty
    where id = v_product.id;

    v_cover_image := case
      when jsonb_typeof(v_product.images) = 'array' and jsonb_array_length(v_product.images) > 0
      then v_product.images ->> 0
      else null
    end;

    v_subtotal := v_subtotal + round(v_product.price * v_qty, 2);

    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'seller_id', v_product.seller_id,
        'product_name', v_product.name,
        'product_image', v_cover_image,
        'selected_variants', v_variants,
        'quantity', v_qty,
        'unit_price', v_product.price,
        'line_total', round(v_product.price * v_qty, 2)
      )
    );
  end loop;

  -- Server-side discount, shipping, and fee calculations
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
    'processing',
    'USD',
    v_subtotal,
    v_discount,
    v_shipping,
    v_fee,
    v_total,
    trim(p_shipping_name),
    trim(p_shipping_email),
    nullif(trim(coalesce(p_shipping_phone, '')), ''),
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
    'processing'
  from jsonb_array_elements(v_prepared_items) as elem;

  -- Optionally clear the caller's Supabase cart after a cart checkout
  if p_clear_cart then
    select c.id into v_cart_id from public.carts c where c.user_id = v_user_id;
    if v_cart_id is not null then
      delete from public.cart_items where cart_id = v_cart_id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'status', 'processing',
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'shipping_amount', v_shipping,
    'tax_amount', v_fee,
    'total_amount', v_total,
    'created_at', v_created_at
  );
end;
$$;

revoke all on function public.place_order(jsonb, text, text, text, jsonb, text, boolean) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, jsonb, text, boolean) to authenticated;

-- Enforce server-validated pricing strictly: disallow direct client INSERT on orders / order_items
drop policy if exists orders_insert_customer on public.orders;
drop policy if exists order_items_insert_customer on public.order_items;
revoke insert on table public.orders from authenticated;
revoke insert on table public.order_items from authenticated;
