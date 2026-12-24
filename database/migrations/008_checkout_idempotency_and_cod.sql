-- Cartivo E-Commerce Platform
-- Migration 008: Checkout idempotency (duplicate submission prevention), phone validation, and COD payment method

alter table public.orders
  add column if not exists payment_method text not null default 'cod'
    check (payment_method in ('cod', 'card', 'upi')),
  add column if not exists idempotency_key text unique;

create index if not exists orders_idempotency_key_idx
  on public.orders (idempotency_key)
  where idempotency_key is not null;

-- Drop older overload so PostgREST resolves a single clean signature
drop function if exists public.place_order(jsonb, text, text, text, jsonb, text, boolean);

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

  -- Idempotency check: prevent duplicate order submissions & double stock deduction
  v_idem_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_idem_key is not null then
    select o.id, o.order_number, o.status, o.payment_method,
           o.subtotal, o.discount_amount, o.shipping_amount, o.tax_amount,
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

  -- Initially enforce Cash on Delivery (COD) strictly on the server
  v_payment_method := lower(trim(coalesce(p_payment_method, 'cod')));
  if v_payment_method <> 'cod' then
    raise exception 'Only Cash on Delivery (COD) is currently supported.' using errcode = '22023';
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

  -- Aggregate requested quantities per product & lock in deterministic UUID order (prevents deadlocks!)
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

    select p.id, p.seller_id, p.name, p.price, p.stock_quantity, p.images, p.is_active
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

    v_cover_image := case
      when jsonb_typeof(v_product.images) = 'array' and jsonb_array_length(v_product.images) > 0
      then v_product.images ->> 0
      else null
    end;

    v_subtotal := v_subtotal + round(v_product.price * v_item.total_qty, 2);

    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'seller_id', v_product.seller_id,
        'product_name', v_product.name,
        'product_image', v_cover_image,
        'selected_variants', coalesce(v_item.selected_variants, '{}'::jsonb),
        'quantity', v_item.total_qty,
        'unit_price', v_product.price,
        'line_total', round(v_product.price * v_item.total_qty, 2)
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
    'processing',
    v_payment_method,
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
    'payment_method', v_payment_method,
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
