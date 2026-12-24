-- Cartivo-Production Migration 04: Reference Configuration Only
-- Run FOURTH in Supabase SQL Editor on Cartivo-Production (after 03_auth_trigger_and_rpcs.sql).
-- Inserts ONLY non-private marketplace taxonomy & initial global commission rule.
-- Contains ZERO development users, orders, payments, sellers, or sample products.

-- 1. Standard marketplace categories (required for product category_id foreign keys)
insert into public.categories (name, slug, description, image_url, is_active, sort_order)
values
  ('Audio & Tech', 'audio-tech', 'Precision-crafted headphones, cameras, and everyday electronics.', '/images/product-headphones.png', true, 1),
  ('Watches & Gear', 'watches-gear', 'Minimalist timepieces, structured bags, and refined carry essentials.', '/images/product-watch.png', true, 2),
  ('Footwear', 'footwear', 'Everyday leather sneakers and thoughtfully constructed staples.', '/images/product-sneakers.png', true, 3),
  ('Home & Living', 'home-living', 'Architectural lighting, kitchen objects, and warm interior pieces.', '/images/product-lamp.png', true, 4),
  ('Apparel', 'apparel', 'Natural-fiber knitwear, tailored silhouettes, and seasonless basics.', '/images/product-sweater.png', true, 5),
  ('Wellness & Care', 'wellness-care', 'Clean botanical skincare and daily restorative essentials.', '/images/product-skincare.png', true, 6)
on conflict (slug) do nothing;

-- 2. Initial global commission rule (10.00% — editable anytime from Admin Console)
insert into public.platform_commissions (name, scope, commission_rate, is_active, notes)
select
  'Default Marketplace Commission',
  'global',
  10.00,
  true,
  'Initial production commission rule. Adjust anytime from /dashboard/admin -> Commissions.'
where not exists (
  select 1 from public.platform_commissions where scope = 'global' and is_active = true
);
