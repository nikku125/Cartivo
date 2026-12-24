-- Cartivo E-Commerce Platform
-- Migration 011: Admin role, consolidated RLS policies, and privileged admin RPCs
-- Security rules:
--   - Signup trigger (private.handle_new_user) STILL allows only 'customer' or 'seller'.
--     Nobody can self-register as 'admin' or escalate via user_metadata/profile UPDATE.
--   - Every admin RPC verifies private.is_admin() from public.profiles.role = 'admin'.
--   - Contains NO hardcoded passwords or credentials.

-- 1. Allow 'admin' role in profiles constraint
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'seller', 'admin'));

-- 2. Private admin check helper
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

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- 3. Consolidated RLS policies (zero duplicate permissive policies)
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select private.is_admin())
  );

drop policy if exists products_select_authenticated on public.products;
create policy products_select_authenticated
  on public.products for select
  to authenticated
  using (
    is_active = true
    or (select auth.uid()) = seller_id
    or (select private.is_admin())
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

drop policy if exists orders_select_customer_or_seller on public.orders;
create policy orders_select_customer_or_seller
  on public.orders for select
  to authenticated
  using (
    (select auth.uid()) = customer_id
    or ((select private.is_seller()) and (select private.is_order_seller(id)))
    or (select private.is_admin())
  );

drop policy if exists order_items_select_customer_or_seller on public.order_items;
create policy order_items_select_customer_or_seller
  on public.order_items for select
  to authenticated
  using (
    (select private.is_order_customer(order_id))
    or ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

drop policy if exists payments_select_customer_own on public.payments;
create policy payments_select_customer_own
  on public.payments for select
  to authenticated
  using (
    (select auth.uid()) = customer_id
    or (select private.is_admin())
  );

drop policy if exists seller_payouts_select_seller_own on public.seller_payouts;
create policy seller_payouts_select_seller_own
  on public.seller_payouts for select
  to authenticated
  using (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

drop policy if exists platform_commissions_select_active on public.platform_commissions;
create policy platform_commissions_select_active
  on public.platform_commissions for select
  to authenticated
  using (
    is_active = true
    or (select private.is_admin())
  );

-- 4. Privileged Admin RPCs (every function enforces private.is_admin())
create or replace function public.admin_cancel_order(
  p_order_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_item record;
  v_reason text;
  v_next_payment_status text;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if v_order.status in ('cancelled', 'refunded') then
    raise exception 'Order is already %.', v_order.status using errcode = 'P0001';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');

  -- Restore stock atomically in deterministic order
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
          when v_reason is not null
          then coalesce(notes || E'\n', '') || 'Cancelled by admin: ' || v_reason
          else coalesce(notes || E'\n', '') || 'Cancelled by admin'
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

revoke all on function public.admin_cancel_order(uuid, text) from public, anon;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;

create or replace function public.admin_delete_order(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_item record;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  -- Restore stock if order wasn't already cancelled/refunded
  if v_order.status not in ('cancelled', 'refunded') then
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
  end if;

  delete from public.payments where order_id = v_order.id;
  delete from public.order_items where order_id = v_order.id;
  delete from public.orders where id = v_order.id;

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'deleted', true
  );
end;
$$;

revoke all on function public.admin_delete_order(uuid) from public, anon;
grant execute on function public.admin_delete_order(uuid) to authenticated;

create or replace function public.admin_delete_product(
  p_product_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select id, name, images into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  delete from public.products where id = v_product.id;

  return jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'images', coalesce(v_product.images, '[]'::jsonb),
    'deleted', true
  );
end;
$$;

revoke all on function public.admin_delete_product(uuid) from public, anon;
grant execute on function public.admin_delete_product(uuid) to authenticated;

create or replace function public.admin_toggle_product_active(
  p_product_id uuid,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  update public.products
    set is_active = p_is_active
  where id = p_product_id
  returning id into v_id;

  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  return jsonb_build_object('id', v_id, 'is_active', p_is_active);
end;
$$;

revoke all on function public.admin_toggle_product_active(uuid, boolean) from public, anon;
grant execute on function public.admin_toggle_product_active(uuid, boolean) to authenticated;

create or replace function public.admin_toggle_seller_verified(
  p_seller_id uuid,
  p_verified boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  update public.profiles
    set is_verified_seller = p_verified
  where id = p_seller_id
    and role = 'seller'
  returning id into v_id;

  if not found then
    raise exception 'Seller not found.' using errcode = 'P0002';
  end if;

  return jsonb_build_object('id', v_id, 'is_verified_seller', p_verified);
end;
$$;

revoke all on function public.admin_toggle_seller_verified(uuid, boolean) from public, anon;
grant execute on function public.admin_toggle_seller_verified(uuid, boolean) to authenticated;

create or replace function public.admin_mark_cod_collected(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_email text;
  v_order record;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select email into v_admin_email from public.profiles where id = (select auth.uid());

  select * into v_order
  from public.orders
  where id = p_order_id
    and payment_method = 'cod'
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
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('cod_verified_by', coalesce(v_admin_email, 'admin'))
  where order_id = v_order.id and provider = 'cod';

  update public.order_items
    set earnings_status = 'eligible'
  where order_id = v_order.id
    and fulfillment_status not in ('cancelled', 'refunded');

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', false);
end;
$$;

revoke all on function public.admin_mark_cod_collected(uuid) from public, anon;
grant execute on function public.admin_mark_cod_collected(uuid) to authenticated;

create or replace function public.admin_update_payout_status(
  p_payout_id uuid,
  p_next_status text,
  p_utr_number text default null,
  p_failure_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_email text;
  v_payout record;
  v_status text;
  v_utr text;
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select email into v_admin_email from public.profiles where id = (select auth.uid());

  v_status := lower(trim(coalesce(p_next_status, '')));
  if v_status not in ('processing', 'completed', 'failed', 'cancelled') then
    raise exception 'Invalid payout status.' using errcode = '22023';
  end if;

  select * into v_payout
  from public.seller_payouts
  where id = p_payout_id
  for update;

  if not found then
    raise exception 'Payout not found.' using errcode = 'P0002';
  end if;

  if v_payout.status in ('completed', 'failed', 'cancelled') then
    raise exception 'Payout is already finalized (%).', v_payout.status using errcode = 'P0001';
  end if;

  v_utr := nullif(trim(coalesce(p_utr_number, '')), '');
  if v_status = 'completed' and v_utr is null and nullif(trim(coalesce(v_payout.razorpay_payout_id, '')), '') is null then
    raise exception 'UTR number is required to mark payout as completed.' using errcode = '22023';
  end if;

  update public.seller_payouts
    set status = v_status,
        utr_number = coalesce(v_utr, utr_number),
        failure_reason = case when v_status = 'failed' then nullif(trim(coalesce(p_failure_reason, '')), '') else failure_reason end,
        processed_at = case when v_status in ('processing', 'completed') then coalesce(processed_at, now()) else processed_at end,
        completed_at = case when v_status = 'completed' then now() else completed_at end,
        verified_by = case when v_status = 'completed' then coalesce(v_admin_email, 'admin') else verified_by end
  where id = v_payout.id;

  return jsonb_build_object(
    'id', v_payout.id,
    'payout_number', v_payout.payout_number,
    'status', v_status
  );
end;
$$;

revoke all on function public.admin_update_payout_status(uuid, text, text, text) from public, anon;
grant execute on function public.admin_update_payout_status(uuid, text, text, text) to authenticated;

create or replace function public.admin_update_global_commission(
  p_rate numeric(5, 2),
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_rate numeric(5, 2);
begin
  if not (select private.is_admin()) then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  v_rate := round(coalesce(p_rate, -1), 2);
  if v_rate < 0 or v_rate > 100 then
    raise exception 'Commission rate must be between 0 and 100.' using errcode = '22023';
  end if;

  update public.platform_commissions
    set is_active = false
  where scope = 'global' and is_active = true;

  insert into public.platform_commissions (name, scope, commission_rate, is_active, notes)
  values (
    'Global Marketplace Commission (' || v_rate::text || '%)',
    'global',
    v_rate,
    true,
    coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Updated from Admin Dashboard')
  )
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'commission_rate', v_rate);
end;
$$;

revoke all on function public.admin_update_global_commission(numeric, text) from public, anon;
grant execute on function public.admin_update_global_commission(numeric, text) to authenticated;
