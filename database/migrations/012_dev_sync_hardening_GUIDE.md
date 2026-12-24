# Incremental Migration 012 — Development Database Sync, Backup, Rollback & Test Guide

Target database: **Existing Cartivo development project (`elvfsxgafeodrhzxkrdg`)**
SQL file: `database/migrations/012_dev_sync_hardening.sql`

> **Do NOT run against `Cartivo-Production`** (for fresh production installs, use `database/production/01` → `04` instead).

---

## 1. Pre-Migration Backup (Required Before Applying)
Because this alters permissions, triggers, and RPCs on your live dev database, take a backup first:

### Option A: Supabase Dashboard Backup
1. Open **Supabase Dashboard → `elvfsxgafeodrhzxkrdg` → Database → Backups**.
2. Create a manual snapshot / verify your latest scheduled backup timestamp.

### Option B: Snapshot Row Counts & Data Before Applying
Run in **SQL Editor** and save the output:
```sql
select
  (select count(*) from public.profiles) as profiles_cnt,
  (select count(*) from public.categories) as categories_cnt,
  (select count(*) from public.products) as products_cnt,
  (select count(*) from public.orders) as orders_cnt,
  (select count(*) from public.order_items) as order_items_cnt,
  (select count(*) from public.payments) as payments_cnt,
  (select count(*) from public.seller_payment_methods) as payment_methods_cnt,
  (select count(*) from public.seller_payouts) as payouts_cnt,
  (select count(*) from public.platform_commissions) as commissions_cnt;

select id, order_number, status, payment_method, payment_status, total_amount
from public.orders
order by created_at desc;
```
*(If you install PostgreSQL client tools locally later, you can also run `pg_dump --format=custom --no-owner --dbname="YOUR_DEV_DB_URL" -f cartivo_dev_backup.dump`.)*

---

## 2. How to Apply to the Development Database
1. Open **Supabase Dashboard → `elvfsxgafeodrhzxkrdg` → SQL Editor**.
2. Click **New query**.
3. Copy and paste the entire contents of `database/migrations/012_dev_sync_hardening.sql`.
4. Click **Run**.
   - Everything runs inside `begin; ... commit;`, so if any statement fails, Postgres rolls back the entire migration automatically with zero partial state.
5. Re-run the row-count query above and confirm **every single table count is identical** to before the migration.

### Quick Verification Query After Applying
```sql
select column_name
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'order_items' and column_name = 'stock_restored_at') or
    (table_name = 'orders' and column_name in ('archived_at', 'archived_by', 'archive_reason')) or
    (table_name = 'seller_payment_methods' and column_name in ('verified_at', 'verified_by'))
  )
order by table_name, column_name;

select trigger_name, event_object_table
from information_schema.triggers
where trigger_name in (
  'trg_seller_payment_methods_verify_guard',
  'trg_orders_prevent_financial_delete',
  'trg_payments_prevent_financial_delete',
  'trg_seller_payouts_prevent_delete'
)
order by event_object_table;
```
Expected: **6 columns** and **4 triggers**.

---

## 3. Rollback Instructions (Data-Preserving)
If you need to revert `012_dev_sync_hardening.sql` without losing any existing rows, run this SQL in **SQL Editor**:

```sql
begin;

-- 1. Remove new triggers (keeps existing data intact)
drop trigger if exists trg_seller_payment_methods_verify_guard on public.seller_payment_methods;
drop trigger if exists trg_orders_prevent_financial_delete on public.orders;
drop trigger if exists trg_payments_prevent_financial_delete on public.payments;
drop trigger if exists trg_seller_payouts_prevent_delete on public.seller_payouts;

-- 2. Drop new RPCs added in 012
drop function if exists public.seller_update_order_item_status(uuid, text);
drop function if exists public.admin_refund_order(uuid, text);
drop function if exists public.admin_confirm_cod_refund(uuid, text, text);
drop function if exists public.mark_razorpay_refund_confirmed(text, text, bigint, text, jsonb);
drop function if exists public.admin_archive_order(uuid, text);
drop function if exists public.admin_verify_seller_payout_method(uuid, boolean);
drop function if exists private.payout_snapshot_matches_method(jsonb, text, text, text, text, text, text);
drop function if exists private.enforce_payout_method_verification();
drop function if exists private.prevent_financial_order_delete();
drop function if exists private.prevent_financial_payment_delete();
drop function if exists private.prevent_completed_payout_delete();

-- 3. Restore previous grants/policies ONLY if rolling back app code to commit 31d6c13 too
grant update (fulfillment_status) on table public.order_items to authenticated;
drop policy if exists order_items_update_seller on public.order_items;
create policy order_items_update_seller
  on public.order_items for update
  to authenticated
  using ((select auth.uid()) = seller_id and (select private.is_seller()))
  with check ((select auth.uid()) = seller_id and (select private.is_seller()));

-- Note: New nullable columns (stock_restored_at, archived_at, archived_by, archive_reason,
-- verified_at, verified_by) are harmless to keep and preserve audit metadata.
-- Only drop them after verifying nothing references them:
-- alter table public.order_items drop column if exists stock_restored_at;
-- alter table public.orders drop column if exists archived_at, drop column if exists archived_by, drop column if exists archive_reason;
-- alter table public.seller_payment_methods drop column if exists verified_at, drop column if exists verified_by;

commit;
```
To restore the exact pre-012 versions of `cancel_order`, `admin_cancel_order`, `admin_delete_order`, `mark_cod_order_collected`, `admin_mark_cod_collected`, `request_seller_payout`, `update_seller_payout_status`, and `admin_update_payout_status`, re-run the corresponding `create or replace function` blocks from `database/migrations/010_payments_commissions_payouts.sql` and `011_admin_role_and_powers.sql` (or restore the Supabase backup).

---

## 4. Functional & Security Test Checklist (Run After Applying)

### Customer Workflow
1. Browse catalog, filter by category/price, view product detail page, add to cart & wishlist.
2. Place a **COD** order → confirm stock decrements and order shows `processing` / `pending`.
3. Cancel the COD order from **My Orders** → confirm stock increments **once**, `order_items.stock_restored_at` is set, and cancelling again is rejected.
4. Confirm a customer **cannot** call `seller_update_order_item_status`, `admin_*`, or `mark_razorpay_refund_confirmed` (raises `42501`).

### Seller Workflow
1. Add/edit/delete own product + upload image to `product-images`.
2. On a COD order item: transition `pending → processing → shipped → delivered` via Seller Dashboard → confirm parent `orders.status` updates accordingly.
3. Confirm backward transition (`delivered → shipped`) is rejected.
4. Confirm direct Data API attempt `supabase.from("order_items").update({ fulfillment_status: "cancelled" })` fails with **permission denied**.
5. Confirm seller **cannot** fulfill an unpaid UPI order (`payment_status <> 'paid'`).
6. Add a UPI or bank payout method → confirm `is_verified = false` and **Request Payout** is disabled/rejected until admin verifies.
7. Confirm seller **cannot** read `account_number_encrypted`, `razorpay_contact_id`, or `razorpay_fund_account_id` via Data API.

### Admin Workflow
1. Verify/revoke seller payout method in **Admin → Payouts → Seller Payout Methods**.
2. Toggle seller verified status, hide/publish/remove a seller product (verify Storage image deletes cleanly).
3. Mark a COD order as **COD Collected** → confirm seller earnings become `eligible`.
4. Confirm **Delete** is blocked/hidden on paid/settled/shipped/delivered/refunded orders; **Archive** moves them cleanly to the **Archived** tab while keeping `orders`, `order_items`, and `payments` intact.
5. Confirm **Delete** still works on an unpaid, cancelled draft order.
6. Confirm direct SQL `delete from public.payments where status = 'captured'` and `delete from public.seller_payouts where status = 'completed'` raise exceptions.

### Refund Workflow (Razorpay vs. Manual COD)
1. **Razorpay order:** call `admin_refund_order(order_id, 'reason')` → verify `orders.payment_status = 'refund_pending'`, `payments.status = 'refund_pending'`, `metadata.refund_type = 'razorpay_pending'`, stock restored **once**. Confirm it is **NOT** marked `'refunded'` yet!
2. Calling `admin_refund_order` a second time → rejected (no duplicate refund, no duplicate stock restore).
3. Calling `admin_confirm_cod_refund` on a Razorpay order → rejected (`only allowed for COD orders`).
4. Calling `mark_razorpay_refund_confirmed` with a fake/non-`rfnd_` ID or as non-`service_role` → rejected.
5. Calling `mark_razorpay_refund_confirmed` as `service_role` with a valid `rfnd_...` ID → marks `payments.status = 'refunded'`, `orders.payment_status = 'refunded'`, `metadata.refund_type = 'razorpay_confirmed'`. Second call returns `duplicate: true`.
6. **COD order:** after `COD Collected`, call `admin_refund_order` → moves to `refund_pending` with `metadata.refund_type = 'cod_manual_pending'`. Then call `admin_confirm_cod_refund(order_id, 'CASH-REF-001', 'returned')` → marks `refunded` with `metadata.refund_type = 'cod_manual_confirmed'` and `cod_refund_reference = 'CASH-REF-001'`.

### Payout Destination Change & Snapshot Lock
1. Admin verifies seller method `M` (`old@okaxis`).
2. Seller requests payout `PAY-1` against `M` (`destination_snapshot` records `old@okaxis`).
3. Seller edits `M` to `new@ybl` → trigger automatically sets `is_verified = false`, `verified_at = null`, `verified_by = null`, `razorpay_fund_account_id = null`.
4. Admin tries to move `PAY-1` to `processing` or `completed` → **blocked** (method unverified).
5. Admin reverifies `M` (now `new@ybl`) and tries again to process `PAY-1` → **STILL blocked** (`destination_snapshot` `old@okaxis` ≠ live `new@ybl`!).
6. Admin marks `PAY-1` as `failed`/`cancelled`; seller submits a new payout `PAY-2` against reverified `new@ybl` → `PAY-2` succeeds with matching snapshot.
