# Cartivo-Production Database Setup Guide

Clean, ordered SQL bundle for your separate **`Cartivo-Production`** Supabase project.
**ZERO development users, orders, payments, or sample products are included.**

## 1. SQL Editor Execution Order (Run One File at a Time)
Open **Supabase Dashboard → `Cartivo-Production` → SQL Editor**, paste and run each file in exact order:

1. `01_schema_and_extensions.sql` — Extensions (`pgcrypto`), `private` schema, all 12 tables, constraints, indexes, and `updated_at` triggers.
2. `02_auth_helpers_grants_rls_storage.sql` — `private.is_*` helpers, **explicit schema/table/column API grants** for `anon`, `authenticated`, and `service_role`, consolidated RLS on all 12 tables, `product-images` & `avatars` Storage buckets + RLS (**includes admin delete fix on `product-images`**).
3. `03_auth_trigger_and_rpcs.sql` — `on_auth_user_created` trigger (`customer`/`seller` only), payout-verification, snapshot-match & financial-delete protection triggers, `get_public_sellers`, `place_order`, `cancel_order`, `seller_update_order_item_status`, `get_seller_payout_summary`, `request_seller_payout`, 6 `service_role` payment settlement/refund RPCs (including `mark_razorpay_refund_confirmed`), and 12 admin RPCs (including `admin_refund_order`, `admin_confirm_cod_refund`, `admin_archive_order`, `admin_verify_seller_payout_method`).
4. `04_reference_config.sql` — 6 marketplace categories + initial `10.00%` global commission rule (no users/products/orders).

## 2. Verify Setup in SQL Editor
```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

select id, public, file_size_limit from storage.buckets order by id;
select count(*) as categories from public.categories;
select scope, commission_rate, is_active from public.platform_commissions;
```
Expected: **12 tables** with `rowsecurity = true`, **2 buckets** (`avatars`, `product-images`), **6 categories**, **1 active global commission (`10.00`)**.

Also run **Database → Advisors → Security** to confirm **0 RLS errors**.

## 3. Promote Your First Production Admin
Signup NEVER allows self-registering as `admin`. After creating and verifying your own email account on the production site (or via Auth → Users → Add user):
```sql
update public.profiles
set role = 'admin', full_name = 'Cartivo Admin'
where lower(email) = 'YOUR_PRODUCTION_ADMIN_EMAIL';
```

## 4. Supabase Authentication & Redirect URL Settings
In **`Cartivo-Production` → Authentication**:
- **URL Configuration:**
  - **Site URL:** `https://YOUR_VERCEL_DOMAIN.vercel.app` (or your custom domain)
  - **Redirect URLs:**
    - `https://YOUR_VERCEL_DOMAIN.vercel.app/auth/callback`
    - `https://YOUR_VERCEL_DOMAIN.vercel.app/reset-password`
    - `https://*.vercel.app/auth/callback` *(optional, for Vercel preview branches)*
- **Sign In / Providers → Email:**
  - Enable Email provider
  - Confirm email: **ON**
  - Email OTP length: **`6`**
  - Minimum password length: **`8`** (require letters & digits recommended)
  - Leaked password protection: **ON** (Pro plan+)
- **Emails → SMTP Settings:**
  - Configure a **transactional SMTP provider** (e.g. Resend, Postmark, AWS SES, or Brevo) rather than personal Gmail for production deliverability.
- **Emails → Templates → Confirm sign up:**
  - Include `{{ .Token }}` so users receive the 6-digit OTP code.

## 5. Required Vercel Environment Variable **Names** (No Values Stored Here)
### Required Now (Core App)
- `NEXT_PUBLIC_SUPABASE_URL` *(Production project URL)*
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` *(Production publishable key)*
- `SUPABASE_SERVICE_ROLE_KEY` *(Server-only secret/service_role key — NEVER prefix with `NEXT_PUBLIC_`)*

### Required When Enabling Razorpay UPI Payments
- `RAZORPAY_KEY_ID` *(start with `rzp_test_...` before approving live `rzp_live_...`)*
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` *(optional public mirror; server already exposes `keyId` via `/api/payments/config`)*
- `RAZORPAY_KEY_SECRET` *(Server-only)*
- `RAZORPAY_WEBHOOK_SECRET` *(Server-only; point webhook to `https://YOUR_DOMAIN/api/payments/razorpay/webhook` for `payment.captured`, `order.paid`, `payment.failed`)*
- `RAZORPAY_USD_TO_INR_RATE` *(optional; defaults to `84`)*

### Optional Server-Only / Feature Keys
- `SUPABASE_SECRET_KEY` *(alternative name accepted if you use Supabase's new secret key instead of `SUPABASE_SERVICE_ROLE_KEY`)*
- `PAYOUT_ENCRYPTION_KEY` *(64-hex-char / 32-byte key for AES-256-GCM encryption of seller bank account numbers at rest)*
- `ADMIN_API_SECRET` *(min 16 chars for bearer-protected `/api/admin/*` routes)*
- `GOOGLE_MAPS_API_KEY` *(optional server-side Google Geocoding API for exact colony/gali addresses)*
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` *(optional fallback checked in `src/app/api/geocode/route.ts`; prefer server-only `GOOGLE_MAPS_API_KEY`)*

## 6. Issues Caught & Fixed in This Production Bundle
1. **Explicit `GRANT USAGE ON SCHEMA public` & `GRANT ALL ... TO service_role`** added for all 12 tables (production projects with automatic Data API exposure disabled require explicit grants).
2. **Admin Storage Delete Fix:** `004_storage_product_images.sql` only allowed owning sellers to delete from `product-images`; `02_auth_helpers_grants_rls_storage.sql` adds `or (select private.is_admin())` so Admin product removal cleanly deletes uploaded images in production.
3. **Consolidated UPI Regex (`{2,200}`):** Uses the fixed PostgreSQL-compatible repetition count (dev migration `010` had `{2,256}` initially before patching live).
4. **No Redundant Function Overloads:** `place_order` and `cancel_order` are created once in their final secure versions.
5. **Order Fulfillment & Safe Refund Security:** Revoked direct client `UPDATE` on `order_items`; sellers can only advance fulfillment (`processing` / `shipped` / `delivered`) through `seller_update_order_item_status()`. Added `stock_restored_at` idempotency guard. `admin_refund_order()` keeps Razorpay & unconfirmed COD orders at `refund_pending`; Razorpay payments only become `refunded` via `service_role` `mark_razorpay_refund_confirmed()` (`rfnd_...`), and manual COD refunds are confirmed separately via `admin_confirm_cod_refund()` with a transfer reference.
6. **Seller Payout Verification & Snapshot Lock:** `private.enforce_payout_method_verification()` resets `is_verified`, `verified_at`, `verified_by`, and `razorpay_fund_account_id` whenever UPI/bank details change; `account_number_encrypted` is excluded from `authenticated` `SELECT`; `request_seller_payout()` requires `is_verified = true`; and payout status RPCs require **both** `is_verified = true` **and** exact match between `destination_snapshot` and the live `seller_payment_methods` row (`private.payout_snapshot_matches_method()`).
7. **Financial Record Protection & Safe Archival:** `BEFORE DELETE` triggers block deleting settled/refunded orders, settled payments, and processing/completed payouts. Added `orders.archived_at` soft-archival and `admin_archive_order()`, restricting `admin_delete_order()` strictly to unpaid non-settled orders.
