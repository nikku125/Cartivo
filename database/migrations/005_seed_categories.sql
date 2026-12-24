-- Cartivo E-Commerce Platform
-- Migration 005: Standard marketplace category taxonomy
-- Required so sellers can assign real category_id foreign keys when creating products.

insert into public.categories (name, slug, description, image_url, is_active, sort_order)
values
  ('Audio & Tech', 'audio-tech', 'Precision-crafted headphones, cameras, and everyday electronics.', '/images/product-headphones.png', true, 1),
  ('Watches & Gear', 'watches-gear', 'Minimalist timepieces, structured bags, and refined carry essentials.', '/images/product-watch.png', true, 2),
  ('Footwear', 'footwear', 'Everyday leather sneakers and thoughtfully constructed staples.', '/images/product-sneakers.png', true, 3),
  ('Home & Living', 'home-living', 'Architectural lighting, kitchen objects, and warm interior pieces.', '/images/product-lamp.png', true, 4),
  ('Apparel', 'apparel', 'Natural-fiber knitwear, tailored silhouettes, and seasonless basics.', '/images/product-sweater.png', true, 5),
  ('Wellness & Care', 'wellness-care', 'Clean botanical skincare and daily restorative essentials.', '/images/product-skincare.png', true, 6)
on conflict (slug) do nothing;
