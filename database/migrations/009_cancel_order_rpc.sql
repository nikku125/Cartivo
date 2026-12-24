-- Cartivo E-Commerce Platform
-- Migration 009: Atomic customer order cancellation RPC with stock restoration
-- Security rules:
--   - Only the owning customer (auth.uid() = customer_id) can cancel.
--   - Only 'pending' or 'processing' orders can be cancelled (not shipped/delivered).
--   - Restores products.stock_quantity atomically and records cancellation reason.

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
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required to cancel an order.' using errcode = '28000';
  end if;

  select o.id, o.order_number, o.customer_id, o.status, o.notes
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
    set fulfillment_status = 'cancelled'
  where order_id = v_order.id;

  update public.orders
    set status = 'cancelled',
        notes = case
          when v_reason_text is not null
          then coalesce(notes || E'\n', '') || 'Cancelled by customer: ' || v_reason_text
          else coalesce(notes || E'\n', '') || 'Cancelled by customer'
        end
  where id = v_order.id;

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'cancelled'
  );
end;
$$;

revoke all on function public.cancel_order(uuid, text) from public, anon;
grant execute on function public.cancel_order(uuid, text) to authenticated;
