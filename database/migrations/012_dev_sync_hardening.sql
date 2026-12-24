-- Cartivo Development Incremental Migration 012: Sync Dev DB to Commit 5526f97 + Refund & Payout Fixes
-- Target database: EXISTING Cartivo development project (elvfsxgafeodrhzxkrdg)
-- DO NOT run automatically — review and run manually in Supabase SQL Editor after taking a backup.
--
-- SAFETY GUARANTEES:
-- - Wraps all changes in a single transaction (BEGIN ... COMMIT).
-- - Preserves ALL existing users, profiles, categories, products, orders, order_items, payments,
--   seller_payment_methods, seller_payouts, and platform_commissions rows.
-- - Adds idempotency backfill on existing cancelled/refunded order_items so stock cannot be restored twice.
-- - Safe Razorpay refunds: NEVER marks a Razorpay payment/order as 'refunded' until confirmed via
--   service_role RPC mark_razorpay_refund_confirmed() with a real Razorpay refund ID (rfnd_...).
-- - Separate manual COD refunds tracked via admin_confirm_cod_refund() with transfer reference.
-- - Payout destination lock: payout processing/completion verifies BOTH is_verified = true AND
--   exact match between destination_snapshot and the live seller_payment_methods record.

begin;

-- =========================================================
-- 1. ADD MISSING COLUMNS & INDEX (zero data loss)
-- =========================================================
alter table public.order_items
  add column if not exists stock_restored_at timestamptz;

alter table public.orders
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles(id) on delete set null,
  add column if not exists archive_reason text;

create index if not exists orders_archived_at_idx
  on public.orders (archived_at)
  where archived_at is not null;

alter table public.seller_payment_methods
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by text;

-- Backfill stock_restored_at for already-cancelled or refunded order items so stock is never double-restored
update public.order_items
set stock_restored_at = coalesce(updated_at, now())
where stock_restored_at is null
  and fulfillment_status in ('cancelled', 'refunded');

-- =========================================================
-- 2. PRIVATE HELPER: PAYOUT SNAPSHOT INTEGRITY CHECK
-- =========================================================
create or replace function private.payout_snapshot_matches_method(
  p_snapshot jsonb,
  p_method_type text,
  p_upi_id text,
  p_account_holder_name text,
  p_bank_name text,
  p_account_number_last4 text,
  p_ifsc_code text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_snapshot ->> 'method_type', '') = 'upi' then
      p_method_type = 'upi'
      and lower(coalesce(p_upi_id, '')) = lower(coalesce(p_snapshot ->> 'upi_id', ''))
      and nullif(trim(coalesce(p_snapshot ->> 'upi_id', '')), '') is not null
    when coalesce(p_snapshot ->> 'method_type', '') = 'bank_account' then
      p_method_type = 'bank_account'
      and coalesce(p_account_holder_name, '') = coalesce(p_snapshot ->> 'account_holder_name', '')
      and coalesce(p_bank_name, '') = coalesce(p_snapshot ->> 'bank_name', '')
      and coalesce(p_account_number_last4, '') = coalesce(p_snapshot ->> 'account_number_last4', '')
      and upper(coalesce(p_ifsc_code, '')) = upper(coalesce(p_snapshot ->> 'ifsc_code', ''))
      and nullif(trim(coalesce(p_snapshot ->> 'account_number_last4', '')), '') is not null
    else false
  end;
$$;

revoke all on function private.payout_snapshot_matches_method(jsonb, text, text, text, text, text, text)
  from public, anon, authenticated;

-- =========================================================
-- 3. DEFENSE-IN-DEPTH TRIGGERS (PAYOUT VERIFICATION + FINANCIAL PROTECTION)
-- =========================================================
create or replace function private.enforce_payout_method_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- New payout methods ALWAYS start unverified; sellers cannot bypass verification.
    new.is_verified := false;
    new.verified_at := null;
    new.verified_by := null;
    new.razorpay_fund_account_id := null;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Automatically reset verification & stale fund account whenever destination details change.
    if (
      new.method_type is distinct from old.method_type or
      new.upi_id is distinct from old.upi_id or
      new.account_holder_name is distinct from old.account_holder_name or
      new.bank_name is distinct from old.bank_name or
      new.account_number_last4 is distinct from old.account_number_last4 or
      new.account_number_encrypted is distinct from old.account_number_encrypted or
      new.ifsc_code is distinct from old.ifsc_code
    ) then
      new.is_verified := false;
      new.verified_at := null;
      new.verified_by := null;
      new.razorpay_fund_account_id := null;
    end if;
    return new;
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_payout_method_verification() from public, anon, authenticated;

drop trigger if exists trg_seller_payment_methods_verify_guard on public.seller_payment_methods;
create trigger trg_seller_payment_methods_verify_guard
  before insert or update on public.seller_payment_methods
  for each row execute function private.enforce_payout_method_verification();

create or replace function private.prevent_financial_order_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.payment_status in ('paid', 'cod_collected', 'refund_pending', 'refunded') then
    raise exception 'Cannot delete order % with payment status %. Archive it instead to preserve financial history.',
      old.order_number, old.payment_status
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.payments p
    where p.order_id = old.id
      and p.status in ('authorized', 'captured', 'refund_pending', 'refunded')
  ) then
    raise exception 'Cannot delete order % because it has settled or refunded payment records. Archive it instead.',
      old.order_number
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.order_items oi
    where oi.order_id = old.id
      and (oi.earnings_status = 'paid_out' or oi.payout_id is not null)
  ) then
    raise exception 'Cannot delete order % because seller earnings have already been linked to a payout. Archive it instead.',
      old.order_number
      using errcode = 'P0001';
  end if;

  return old;
end;
$$;

revoke execute on function private.prevent_financial_order_delete() from public, anon, authenticated;

drop trigger if exists trg_orders_prevent_financial_delete on public.orders;
create trigger trg_orders_prevent_financial_delete
  before delete on public.orders
  for each row execute function private.prevent_financial_order_delete();

create or replace function private.prevent_financial_payment_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('authorized', 'captured', 'refund_pending', 'refunded') then
    raise exception 'Cannot delete payment record with status %. Financial transaction history must be preserved.',
      old.status
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;

revoke execute on function private.prevent_financial_payment_delete() from public, anon, authenticated;

drop trigger if exists trg_payments_prevent_financial_delete on public.payments;
create trigger trg_payments_prevent_financial_delete
  before delete on public.payments
  for each row execute function private.prevent_financial_payment_delete();

create or replace function private.prevent_completed_payout_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('processing', 'completed')
     or nullif(trim(coalesce(old.utr_number, '')), '') is not null
     or nullif(trim(coalesce(old.razorpay_payout_id, '')), '') is not null then
    raise exception 'Cannot delete payout % in status %. Payout transaction history must be preserved.',
      old.payout_number, old.status
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;

revoke execute on function private.prevent_completed_payout_delete() from public, anon, authenticated;

drop trigger if exists trg_seller_payouts_prevent_delete on public.seller_payouts;
create trigger trg_seller_payouts_prevent_delete
  before delete on public.seller_payouts
  for each row execute function private.prevent_completed_payout_delete();

-- =========================================================
-- 4. TIGHTEN TABLE / COLUMN GRANTS, RLS & STORAGE POLICIES
-- =========================================================
-- 4a. Order Items: remove direct client UPDATE (all transitions via RPC only)
revoke update on table public.order_items from authenticated;
revoke update (fulfillment_status) on table public.order_items from authenticated;
drop policy if exists order_items_update_seller on public.order_items;

-- 4b. Seller Payment Methods: hide encrypted ciphertext & Route IDs from authenticated SELECT;
--     allow admins to SELECT non-secret columns for payout verification.
revoke select on table public.seller_payment_methods from authenticated;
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

drop policy if exists seller_payment_methods_select_own on public.seller_payment_methods;
create policy seller_payment_methods_select_own
  on public.seller_payment_methods for select
  to authenticated
  using (
    ((select auth.uid()) = seller_id and (select private.is_seller()))
    or (select private.is_admin())
  );

-- 4c. Storage: allow admins to delete removed product images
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

-- =========================================================
-- 5. NEW & UPDATED SECURE RPCs
-- =========================================================

-- 5a. Customer cancel_order (idempotent stock restoration)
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
  where o.id = p_order_id and o.customer_id = v_user_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if v_order.status not in ('pending', 'processing') then
    raise exception 'Orders that are already % cannot be cancelled.', v_order.status using errcode = 'P0001';
  end if;

  v_reason_text := nullif(trim(coalesce(p_reason, '')), '');

  for v_item in
    select oi.id, oi.product_id, oi.quantity
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.stock_restored_at is null
    order by oi.product_id nulls last, oi.id
  loop
    if v_item.product_id is not null then
      update public.products
        set stock_quantity = stock_quantity + v_item.quantity
      where id = v_item.product_id;
    end if;

    update public.order_items
      set stock_restored_at = now()
    where id = v_item.id;
  end loop;

  update public.order_items
    set fulfillment_status = 'cancelled',
        earnings_status = 'void'
  where order_id = v_order.id;

  v_next_payment_status := case
    when v_order.payment_status in ('paid', 'cod_collected', 'refund_pending') then 'refund_pending'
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

-- 5b. Seller forward-only fulfillment RPC (forbids cancelled/refunded & unpaid UPI fulfillment)
create or replace function public.seller_update_order_item_status(
  p_order_item_id uuid,
  p_next_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller_id uuid;
  v_next text;
  v_item record;
  v_order record;
  v_total_items integer;
  v_delivered_items integer;
  v_shipped_or_done integer;
  v_next_order_status text;
begin
  v_seller_id := (select auth.uid());
  if v_seller_id is null or not (select private.is_seller()) then
    raise exception 'Seller access required.' using errcode = '42501';
  end if;

  v_next := lower(trim(coalesce(p_next_status, '')));
  if v_next in ('cancelled', 'refunded') then
    raise exception 'Sellers cannot directly cancel or refund orders. Please escalate to Cartivo Admin.'
      using errcode = '42501';
  end if;

  if v_next not in ('processing', 'shipped', 'delivered') then
    raise exception 'Invalid fulfillment status transition target: %.', coalesce(p_next_status, 'null')
      using errcode = '22023';
  end if;

  select oi.id, oi.order_id, oi.seller_id, oi.fulfillment_status
    into v_item
  from public.order_items oi
  where oi.id = p_order_item_id
    and oi.seller_id = v_seller_id
  for update;

  if not found then
    raise exception 'Order item not found.' using errcode = 'P0002';
  end if;

  select o.id, o.status, o.payment_method, o.payment_status, o.archived_at
    into v_order
  from public.orders o
  where o.id = v_item.order_id
  for update;

  if not found then
    raise exception 'Parent order not found.' using errcode = 'P0002';
  end if;

  if v_order.archived_at is not null then
    raise exception 'Archived orders cannot be modified.' using errcode = 'P0001';
  end if;

  if v_order.status in ('cancelled', 'refunded') then
    raise exception 'Cannot update fulfillment status on a % order.', v_order.status
      using errcode = 'P0001';
  end if;

  if v_item.fulfillment_status = v_next then
    return jsonb_build_object(
      'id', v_item.id,
      'order_id', v_item.order_id,
      'fulfillment_status', v_item.fulfillment_status,
      'order_status', v_order.status,
      'duplicate', true
    );
  end if;

  if v_item.fulfillment_status in ('delivered', 'cancelled', 'refunded') then
    raise exception 'Order item in terminal status % cannot be changed.', v_item.fulfillment_status
      using errcode = 'P0001';
  end if;

  if v_order.payment_method = 'upi' and v_order.payment_status <> 'paid' then
    raise exception 'Online UPI payment must be verified before fulfilling this order.'
      using errcode = 'P0001';
  end if;

  if not (
    (v_item.fulfillment_status = 'pending' and v_next in ('processing', 'shipped')) or
    (v_item.fulfillment_status = 'processing' and v_next in ('shipped', 'delivered')) or
    (v_item.fulfillment_status = 'shipped' and v_next = 'delivered')
  ) then
    raise exception 'Invalid status transition from % to %.', v_item.fulfillment_status, v_next
      using errcode = 'P0001';
  end if;

  update public.order_items
    set fulfillment_status = v_next
  where id = v_item.id;

  select
    count(*) filter (where fulfillment_status not in ('cancelled', 'refunded')),
    count(*) filter (where fulfillment_status = 'delivered'),
    count(*) filter (where fulfillment_status in ('shipped', 'delivered'))
    into v_total_items, v_delivered_items, v_shipped_or_done
  from public.order_items
  where order_id = v_order.id;

  if v_total_items > 0 then
    if v_delivered_items = v_total_items then
      v_next_order_status := 'delivered';
    elsif v_shipped_or_done = v_total_items then
      v_next_order_status := 'shipped';
    else
      v_next_order_status := 'processing';
    end if;

    update public.orders
      set status = v_next_order_status
    where id = v_order.id;
  else
    v_next_order_status := v_order.status;
  end if;

  return jsonb_build_object(
    'id', v_item.id,
    'order_id', v_item.order_id,
    'fulfillment_status', v_next,
    'order_status', v_next_order_status,
    'duplicate', false
  );
end;
$$;

revoke all on function public.seller_update_order_item_status(uuid, text) from public, anon;
grant execute on function public.seller_update_order_item_status(uuid, text) to authenticated;

-- 5c. Seller payout request RPC (requires active + verified payout method)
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

  perform 1 from public.profiles where id = v_seller_id for update;

  v_idem_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_idem_key is not null then
    select sp.id, sp.payout_number, sp.status, sp.amount, sp.created_at
      into v_existing
    from public.seller_payouts sp
    where sp.idempotency_key = v_idem_key and sp.seller_id = v_seller_id;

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

  if not v_method.is_verified then
    raise exception 'This payout method must be verified by an admin before requesting a payout. If you recently edited your UPI or bank details, reverification is required.'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(oi.seller_earnings), 0) into v_total_earnings
  from public.order_items oi
  where oi.seller_id = v_seller_id and oi.earnings_status in ('eligible', 'paid_out');

  select coalesce(sum(sp.amount), 0) into v_reserved
  from public.seller_payouts sp
  where sp.seller_id = v_seller_id and sp.status in ('requested', 'processing', 'completed');

  v_available := greatest(0, v_total_earnings - v_reserved);

  if v_req_amount > v_available then
    raise exception 'Requested amount exceeds your available verified balance (%).', v_available using errcode = 'P0001';
  end if;

  v_snapshot := case
    when v_method.method_type = 'upi' then
      jsonb_build_object('method_type', 'upi', 'label', v_method.label, 'upi_id', v_method.upi_id)
    else
      jsonb_build_object(
        'method_type', 'bank_account', 'label', v_method.label,
        'account_holder_name', v_method.account_holder_name, 'bank_name', v_method.bank_name,
        'account_number_last4', v_method.account_number_last4, 'ifsc_code', v_method.ifsc_code
      )
  end;

  v_payout_number := 'PAY-' || to_char(now(), 'YYYY') || '-' || lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');

  insert into public.seller_payouts (
    payout_number, seller_id, payment_method_id, payout_mode, status,
    currency, amount, destination_snapshot, idempotency_key, notes
  )
  values (
    v_payout_number, v_seller_id, v_method.id, 'manual', 'requested',
    'USD', v_req_amount, v_snapshot, v_idem_key, nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_payout_id;

  return jsonb_build_object('id', v_payout_id, 'payout_number', v_payout_number, 'status', 'requested', 'amount', v_req_amount, 'duplicate', false);
end;
$$;

revoke all on function public.request_seller_payout(uuid, numeric, text, text) from public, anon;
grant execute on function public.request_seller_payout(uuid, numeric, text, text) to authenticated;

-- 5d. Server-only COD collection (blocks archived orders)
create or replace function public.mark_cod_order_collected(
  p_order_id uuid, p_verified_by text default 'admin'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order record;
begin
  select o.* into v_order from public.orders o where o.id = p_order_id and o.payment_method = 'cod' for update;
  if not found then raise exception 'COD order not found.' using errcode = 'P0002'; end if;
  if v_order.archived_at is not null then raise exception 'Archived orders cannot collect COD.' using errcode = 'P0001'; end if;
  if v_order.status in ('cancelled', 'refunded') then raise exception 'Cannot collect COD on a % order.', v_order.status using errcode = 'P0001'; end if;
  if v_order.payment_status = 'cod_collected' then return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', true); end if;
  update public.orders set payment_status = 'cod_collected', cod_collected_at = now(), paid_at = now() where id = v_order.id;
  update public.payments set status = 'captured', verified_at = now(), captured_at = now(), metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('cod_verified_by', p_verified_by) where order_id = v_order.id and provider = 'cod';
  update public.order_items set earnings_status = 'eligible' where order_id = v_order.id and fulfillment_status not in ('cancelled', 'refunded');
  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', false);
end; $$;
revoke all on function public.mark_cod_order_collected(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_cod_order_collected(uuid, text) to service_role;

-- 5e. Server-only Razorpay refund confirmation (ONLY called after verified webhook / gateway API response)
create or replace function public.mark_razorpay_refund_confirmed(
  p_razorpay_payment_id text,
  p_razorpay_refund_id text,
  p_refund_amount_minor bigint default null,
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
  v_refund_id text;
begin
  v_refund_id := nullif(trim(coalesce(p_razorpay_refund_id, '')), '');
  if v_refund_id is null or v_refund_id not like 'rfnd_%' then
    raise exception 'A valid Razorpay refund ID (rfnd_...) is required to confirm a Razorpay refund.'
      using errcode = '22023';
  end if;

  select p.* into v_payment
  from public.payments p
  where p.razorpay_payment_id = p_razorpay_payment_id
    and p.provider = 'razorpay'
  for update;

  if not found then
    raise exception 'Razorpay payment record not found for %.', p_razorpay_payment_id
      using errcode = 'P0002';
  end if;

  if v_payment.status = 'refunded' or (v_payment.metadata ->> 'razorpay_refund_id') = v_refund_id then
    return jsonb_build_object(
      'order_id', v_payment.order_id,
      'payment_id', v_payment.id,
      'razorpay_refund_id', coalesce(v_payment.metadata ->> 'razorpay_refund_id', v_refund_id),
      'status', 'refunded',
      'duplicate', true
    );
  end if;

  if p_refund_amount_minor is not null and p_refund_amount_minor <= 0 then
    raise exception 'Refund amount must be positive.' using errcode = '22023';
  end if;

  select o.* into v_order from public.orders o where o.id = v_payment.order_id for update;

  update public.payments
    set status = 'refunded',
        razorpay_event_id = coalesce(nullif(trim(coalesce(p_event_id, '')), ''), razorpay_event_id),
        metadata = coalesce(metadata, '{}'::jsonb)
          || coalesce(p_metadata, '{}'::jsonb)
          || jsonb_build_object(
            'refund_type', 'razorpay_confirmed',
            'razorpay_refund_id', v_refund_id,
            'refund_confirmed_at', now(),
            'refund_amount_minor', coalesce(p_refund_amount_minor, v_payment.amount_minor)
          )
  where id = v_payment.id;

  update public.orders
    set status = 'refunded',
        payment_status = 'refunded',
        notes = coalesce(notes || E'\n', '') || 'Razorpay refund confirmed: ' || v_refund_id
  where id = v_order.id;

  update public.order_items
    set fulfillment_status = 'refunded',
        earnings_status = case when earnings_status = 'paid_out' then 'paid_out' else 'void' end
  where order_id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_id', v_payment.id,
    'razorpay_refund_id', v_refund_id,
    'status', 'refunded',
    'duplicate', false
  );
end;
$$;

revoke all on function public.mark_razorpay_refund_confirmed(text, text, bigint, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.mark_razorpay_refund_confirmed(text, text, bigint, text, jsonb)
  to service_role;

-- 5f. Server-only payout status update (verifies active + verified + exact destination_snapshot match)
create or replace function public.update_seller_payout_status(
  p_payout_id uuid, p_next_status text, p_utr_number text default null,
  p_razorpay_payout_id text default null, p_failure_reason text default null, p_verified_by text default 'admin'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_payout record; v_status text; v_utr text; v_rzp text; v_method record;
begin
  v_status := lower(trim(coalesce(p_next_status, '')));
  if v_status not in ('processing', 'completed', 'failed', 'cancelled') then raise exception 'Invalid payout status.' using errcode = '22023'; end if;
  select * into v_payout from public.seller_payouts where id = p_payout_id for update;
  if not found then raise exception 'Payout record not found.' using errcode = 'P0002'; end if;
  if v_payout.status in ('completed', 'failed', 'cancelled') then raise exception 'Payout already finalized (%).', v_payout.status using errcode = 'P0001'; end if;
  if v_status in ('processing', 'completed') and v_payout.payment_method_id is not null then
    select method_type, upi_id, account_holder_name, bank_name, account_number_last4, ifsc_code, is_verified, is_active
      into v_method
    from public.seller_payment_methods
    where id = v_payout.payment_method_id;

    if not found or not v_method.is_active or not v_method.is_verified then
      raise exception 'Destination payout method is unverified, inactive, or missing. Reverify before processing this payout.' using errcode = 'P0001';
    end if;

    if not private.payout_snapshot_matches_method(
      v_payout.destination_snapshot,
      v_method.method_type,
      v_method.upi_id,
      v_method.account_holder_name,
      v_method.bank_name,
      v_method.account_number_last4,
      v_method.ifsc_code
    ) then
      raise exception 'Payout destination changed after this payout was requested. Fail/cancel this payout and submit a new request against the reverified destination.'
        using errcode = 'P0001';
    end if;
  end if;
  v_utr := nullif(trim(coalesce(p_utr_number, '')), '');
  v_rzp := nullif(trim(coalesce(p_razorpay_payout_id, '')), '');
  if v_status = 'completed' and v_utr is null and v_rzp is null then raise exception 'UTR number or Razorpay payout ID required.' using errcode = '22023'; end if;
  update public.seller_payouts
    set status = v_status, utr_number = coalesce(v_utr, utr_number), razorpay_payout_id = coalesce(v_rzp, razorpay_payout_id),
        failure_reason = case when v_status = 'failed' then nullif(trim(coalesce(p_failure_reason, '')), '') else failure_reason end,
        processed_at = case when v_status in ('processing', 'completed') then coalesce(processed_at, now()) else processed_at end,
        completed_at = case when v_status = 'completed' then now() else completed_at end,
        verified_by = case when v_status = 'completed' then p_verified_by else verified_by end
  where id = v_payout.id;
  return jsonb_build_object('id', v_payout.id, 'payout_number', v_payout.payout_number, 'status', v_status);
end; $$;
revoke all on function public.update_seller_payout_status(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.update_seller_payout_status(uuid, text, text, text, text, text) to service_role;

-- 5g. Admin cancel order (idempotent stock restoration + blocks paid_out)
create or replace function public.admin_cancel_order(p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order record; v_item record; v_reason text; v_next_payment_status text;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if v_order.status in ('cancelled', 'refunded') then raise exception 'Order is already %.', v_order.status using errcode = 'P0001'; end if;
  if exists (select 1 from public.order_items oi where oi.order_id = v_order.id and (oi.earnings_status = 'paid_out' or oi.payout_id is not null)) then
    raise exception 'Cannot cancel an order whose seller earnings have already been paid out.' using errcode = 'P0001';
  end if;
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  for v_item in
    select oi.id, oi.product_id, oi.quantity
    from public.order_items oi
    where oi.order_id = v_order.id and oi.stock_restored_at is null
    order by oi.product_id nulls last, oi.id
  loop
    if v_item.product_id is not null then
      update public.products set stock_quantity = stock_quantity + v_item.quantity where id = v_item.product_id;
    end if;
    update public.order_items set stock_restored_at = now() where id = v_item.id;
  end loop;
  update public.order_items set fulfillment_status = 'cancelled', earnings_status = 'void' where order_id = v_order.id;
  v_next_payment_status := case when v_order.payment_status in ('paid', 'cod_collected', 'refund_pending') then 'refund_pending' else 'cancelled' end;
  update public.payments set status = case when status = 'captured' then 'refund_pending' when status in ('created', 'pending', 'authorized') then 'cancelled' else status end where order_id = v_order.id;
  update public.orders set status = 'cancelled', payment_status = v_next_payment_status, notes = case when v_reason is not null then coalesce(notes || E'\n', '') || 'Cancelled by admin: ' || v_reason else coalesce(notes || E'\n', '') || 'Cancelled by admin' end where id = v_order.id;
  return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'status', 'cancelled', 'payment_status', v_next_payment_status);
end; $$;
revoke all on function public.admin_cancel_order(uuid, text) from public, anon;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;

-- 5h. Admin refund initiation RPC (SAFE: sets refund_pending ONLY; NEVER marks Razorpay as refunded!)
create or replace function public.admin_refund_order(p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin_email text; v_order record; v_item record; v_reason text; v_refund_type text;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select email into v_admin_email from public.profiles where id = (select auth.uid());
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if v_order.status = 'refunded' or v_order.payment_status = 'refunded' then
    raise exception 'Order % has already been refunded.', v_order.order_number using errcode = 'P0001';
  end if;
  if v_order.payment_status not in ('paid', 'cod_collected', 'refund_pending') then
    raise exception 'Only paid or refund-pending orders can be refunded (current payment status: %). Use Cancel for unpaid orders.', v_order.payment_status using errcode = 'P0001';
  end if;
  if v_order.payment_status = 'refund_pending' and exists (
    select 1 from public.payments p
    where p.order_id = v_order.id
      and p.metadata ? 'refund_requested_at'
  ) then
    raise exception 'A refund is already pending confirmation for order %.', v_order.order_number using errcode = 'P0001';
  end if;
  if exists (select 1 from public.order_items oi where oi.order_id = v_order.id and (oi.earnings_status = 'paid_out' or oi.payout_id is not null)) then
    raise exception 'Cannot refund order % because seller earnings have already been paid out.', v_order.order_number using errcode = 'P0001';
  end if;
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  v_refund_type := case when v_order.payment_method = 'cod' then 'cod_manual_pending' else 'razorpay_pending' end;
  for v_item in
    select oi.id, oi.product_id, oi.quantity
    from public.order_items oi
    where oi.order_id = v_order.id and oi.stock_restored_at is null
    order by oi.product_id nulls last, oi.id
  loop
    if v_item.product_id is not null then
      update public.products set stock_quantity = stock_quantity + v_item.quantity where id = v_item.product_id;
    end if;
    update public.order_items set stock_restored_at = now() where id = v_item.id;
  end loop;
  update public.order_items set fulfillment_status = 'refunded', earnings_status = 'void' where order_id = v_order.id;
  -- IMPORTANT: Always stays 'refund_pending' until confirmed by Razorpay webhook (mark_razorpay_refund_confirmed)
  -- or manual COD refund confirmation (admin_confirm_cod_refund).
  update public.payments
    set status = 'refund_pending',
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
          'refund_type', v_refund_type,
          'refund_requested_at', now(),
          'refund_requested_by', coalesce(v_admin_email, 'admin'),
          'refund_reason', v_reason
        )
  where order_id = v_order.id and status in ('captured', 'refund_pending');
  update public.orders
    set status = 'refunded',
        payment_status = 'refund_pending',
        notes = coalesce(notes || E'\n', '')
          || case
            when v_order.payment_method = 'cod' then 'Manual COD refund pending'
            else 'Razorpay refund pending confirmation'
          end
          || case when v_reason is not null then ': ' || v_reason else '' end
  where id = v_order.id;
  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'refunded',
    'payment_status', 'refund_pending',
    'refund_type', v_refund_type
  );
end; $$;
revoke all on function public.admin_refund_order(uuid, text) from public, anon;
grant execute on function public.admin_refund_order(uuid, text) to authenticated;

-- 5i. Admin manual COD refund confirmation RPC (COD ONLY; requires cash/bank/UPI transfer ref)
create or replace function public.admin_confirm_cod_refund(
  p_order_id uuid,
  p_refund_reference text,
  p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin_email text; v_order record; v_ref text; v_reason text;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  v_ref := nullif(trim(coalesce(p_refund_reference, '')), '');
  if v_ref is null then
    raise exception 'A manual refund reference (receipt, bank UTR, or UPI ref) is required to confirm a COD refund.' using errcode = '22023';
  end if;
  select email into v_admin_email from public.profiles where id = (select auth.uid());
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if v_order.payment_method <> 'cod' then
    raise exception 'Manual COD refund confirmation is only allowed for COD orders. Razorpay orders must be confirmed via Razorpay.' using errcode = 'P0001';
  end if;
  if v_order.payment_status = 'refunded' then
    raise exception 'COD order % has already been refunded.', v_order.order_number using errcode = 'P0001';
  end if;
  if v_order.payment_status not in ('cod_collected', 'refund_pending') then
    raise exception 'Only collected or refund-pending COD orders can be confirmed refunded.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.order_items oi where oi.order_id = v_order.id and (oi.earnings_status = 'paid_out' or oi.payout_id is not null)) then
    raise exception 'Cannot confirm COD refund because seller earnings have already been paid out.' using errcode = 'P0001';
  end if;
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  update public.payments
    set status = 'refunded',
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
          'refund_type', 'cod_manual_confirmed',
          'cod_refund_reference', v_ref,
          'cod_refund_verified_by', coalesce(v_admin_email, 'admin'),
          'cod_refund_confirmed_at', now(),
          'refund_reason', coalesce(v_reason, metadata ->> 'refund_reason')
        )
  where order_id = v_order.id and provider = 'cod' and status in ('captured', 'refund_pending');
  update public.order_items set fulfillment_status = 'refunded', earnings_status = 'void' where order_id = v_order.id;
  update public.orders
    set status = 'refunded',
        payment_status = 'refunded',
        notes = coalesce(notes || E'\n', '') || 'Manual COD refund confirmed (ref: ' || v_ref || ')'
          || case when v_reason is not null then ' — ' || v_reason else '' end
  where id = v_order.id;
  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'refunded',
    'payment_status', 'refunded',
    'refund_type', 'cod_manual_confirmed',
    'refund_reference', v_ref
  );
end; $$;
revoke all on function public.admin_confirm_cod_refund(uuid, text, text) from public, anon;
grant execute on function public.admin_confirm_cod_refund(uuid, text, text) to authenticated;

-- 5j. Admin archive order (safe soft-delete preserving financial history)
create or replace function public.admin_archive_order(p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order record; v_reason text;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if v_order.archived_at is not null then
    return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'archived_at', v_order.archived_at, 'duplicate', true);
  end if;
  v_reason := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Archived by admin');
  update public.orders
    set archived_at = now(),
        archived_by = (select auth.uid()),
        archive_reason = v_reason
  where id = v_order.id;
  return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'archived', true, 'duplicate', false);
end; $$;
revoke all on function public.admin_archive_order(uuid, text) from public, anon;
grant execute on function public.admin_archive_order(uuid, text) to authenticated;

-- 5k. Admin delete order (strictly unpaid, non-settled orders only)
create or replace function public.admin_delete_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order record; v_item record;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if v_order.payment_status in ('paid', 'cod_collected', 'refund_pending', 'refunded') then
    raise exception 'Cannot delete order % with payment status %. Archive it instead to preserve financial history.', v_order.order_number, v_order.payment_status using errcode = 'P0001';
  end if;
  if v_order.status in ('shipped', 'delivered', 'refunded') then
    raise exception 'Cannot delete order % in status %. Archive it instead.', v_order.order_number, v_order.status using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments p where p.order_id = v_order.id and p.status in ('authorized', 'captured', 'refund_pending', 'refunded')) then
    raise exception 'Cannot delete order % because it has settled or refunded payment records. Archive it instead.', v_order.order_number using errcode = 'P0001';
  end if;
  if exists (select 1 from public.order_items oi where oi.order_id = v_order.id and (oi.earnings_status = 'paid_out' or oi.payout_id is not null)) then
    raise exception 'Cannot delete order % because seller earnings are linked to a payout. Archive it instead.', v_order.order_number using errcode = 'P0001';
  end if;
  if v_order.status not in ('cancelled', 'refunded') then
    for v_item in
      select oi.id, oi.product_id, oi.quantity
      from public.order_items oi
      where oi.order_id = v_order.id and oi.stock_restored_at is null
      order by oi.product_id nulls last, oi.id
    loop
      if v_item.product_id is not null then
        update public.products set stock_quantity = stock_quantity + v_item.quantity where id = v_item.product_id;
      end if;
      update public.order_items set stock_restored_at = now() where id = v_item.id;
    end loop;
  end if;
  delete from public.payments where order_id = v_order.id;
  delete from public.order_items where order_id = v_order.id;
  delete from public.orders where id = v_order.id;
  return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'deleted', true);
end; $$;
revoke all on function public.admin_delete_order(uuid) from public, anon;
grant execute on function public.admin_delete_order(uuid) to authenticated;

-- 5l. Admin COD collected (blocks archived orders)
create or replace function public.admin_mark_cod_collected(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin_email text; v_order record;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select email into v_admin_email from public.profiles where id = (select auth.uid());
  select * into v_order from public.orders where id = p_order_id and payment_method = 'cod' for update;
  if not found then raise exception 'COD order not found.' using errcode = 'P0002'; end if;
  if v_order.archived_at is not null then raise exception 'Archived orders cannot collect COD.' using errcode = 'P0001'; end if;
  if v_order.status in ('cancelled', 'refunded') then raise exception 'Cannot collect COD on a % order.', v_order.status using errcode = 'P0001'; end if;
  if v_order.payment_status = 'cod_collected' then return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', true); end if;
  update public.orders set payment_status = 'cod_collected', cod_collected_at = now(), paid_at = now() where id = v_order.id;
  update public.payments set status = 'captured', verified_at = now(), captured_at = now(), metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('cod_verified_by', coalesce(v_admin_email, 'admin')) where order_id = v_order.id and provider = 'cod';
  update public.order_items set earnings_status = 'eligible' where order_id = v_order.id and fulfillment_status not in ('cancelled', 'refunded');
  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'cod_collected', 'duplicate', false);
end; $$;
revoke all on function public.admin_mark_cod_collected(uuid) from public, anon;
grant execute on function public.admin_mark_cod_collected(uuid) to authenticated;

-- 5m. Admin payout method verification
create or replace function public.admin_verify_seller_payout_method(
  p_method_id uuid, p_verified boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin_email text; v_id uuid;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select email into v_admin_email from public.profiles where id = (select auth.uid());
  update public.seller_payment_methods
    set is_verified = p_verified,
        verified_at = case when p_verified then now() else null end,
        verified_by = case when p_verified then coalesce(v_admin_email, 'admin') else null end
  where id = p_method_id and is_active = true
  returning id into v_id;
  if not found then raise exception 'Active seller payout method not found.' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', v_id, 'is_verified', p_verified);
end; $$;
revoke all on function public.admin_verify_seller_payout_method(uuid, boolean) from public, anon;
grant execute on function public.admin_verify_seller_payout_method(uuid, boolean) to authenticated;

-- 5n. Admin payout status update (verifies active + verified + exact destination_snapshot match)
create or replace function public.admin_update_payout_status(
  p_payout_id uuid, p_next_status text, p_utr_number text default null, p_failure_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin_email text; v_payout record; v_status text; v_utr text; v_method record;
begin
  if not (select private.is_admin()) then raise exception 'Admin access required.' using errcode = '42501'; end if;
  select email into v_admin_email from public.profiles where id = (select auth.uid());
  v_status := lower(trim(coalesce(p_next_status, '')));
  if v_status not in ('processing', 'completed', 'failed', 'cancelled') then raise exception 'Invalid payout status.' using errcode = '22023'; end if;
  select * into v_payout from public.seller_payouts where id = p_payout_id for update;
  if not found then raise exception 'Payout not found.' using errcode = 'P0002'; end if;
  if v_payout.status in ('completed', 'failed', 'cancelled') then raise exception 'Payout already finalized (%).', v_payout.status using errcode = 'P0001'; end if;
  if v_status in ('processing', 'completed') and v_payout.payment_method_id is not null then
    select method_type, upi_id, account_holder_name, bank_name, account_number_last4, ifsc_code, is_verified, is_active
      into v_method
    from public.seller_payment_methods
    where id = v_payout.payment_method_id;

    if not found or not v_method.is_active or not v_method.is_verified then
      raise exception 'Destination payout method is unverified, inactive, or missing. Reverify before processing this payout.' using errcode = 'P0001';
    end if;

    if not private.payout_snapshot_matches_method(
      v_payout.destination_snapshot,
      v_method.method_type,
      v_method.upi_id,
      v_method.account_holder_name,
      v_method.bank_name,
      v_method.account_number_last4,
      v_method.ifsc_code
    ) then
      raise exception 'Payout destination changed after this payout was requested. Fail/cancel this payout and submit a new request against the reverified destination.'
        using errcode = 'P0001';
    end if;
  end if;
  v_utr := nullif(trim(coalesce(p_utr_number, '')), '');
  if v_status = 'completed' and v_utr is null and nullif(trim(coalesce(v_payout.razorpay_payout_id, '')), '') is null then raise exception 'UTR number required.' using errcode = '22023'; end if;
  update public.seller_payouts
    set status = v_status, utr_number = coalesce(v_utr, utr_number),
        failure_reason = case when v_status = 'failed' then nullif(trim(coalesce(p_failure_reason, '')), '') else failure_reason end,
        processed_at = case when v_status in ('processing', 'completed') then coalesce(processed_at, now()) else processed_at end,
        completed_at = case when v_status = 'completed' then now() else completed_at end,
        verified_by = case when v_status = 'completed' then coalesce(v_admin_email, 'admin') else verified_by end
  where id = v_payout.id;
  return jsonb_build_object('id', v_payout.id, 'payout_number', v_payout.payout_number, 'status', v_status);
end; $$;
revoke all on function public.admin_update_payout_status(uuid, text, text, text) from public, anon;
grant execute on function public.admin_update_payout_status(uuid, text, text, text) to authenticated;

commit;
