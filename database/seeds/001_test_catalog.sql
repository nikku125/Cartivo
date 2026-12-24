-- Cartivo E-Commerce Platform
-- Optional TEST / DEV Seed Data (NOT for production)
-- Creates 2 verified test seller storefronts + 9 sample products using the local /images/*.png assets.
-- All IDs are deterministic UUIDs so the script can be re-run safely (idempotent).

do $$
declare
  v_seller_kuro uuid := '11111111-1111-4111-8111-111111111101';
  v_seller_nord uuid := '11111111-1111-4111-8111-111111111102';
  v_cat_audio uuid;
  v_cat_watches uuid;
  v_cat_footwear uuid;
  v_cat_home uuid;
  v_cat_apparel uuid;
  v_cat_wellness uuid;
begin
  select id into v_cat_audio from public.categories where slug = 'audio-tech';
  select id into v_cat_watches from public.categories where slug = 'watches-gear';
  select id into v_cat_footwear from public.categories where slug = 'footwear';
  select id into v_cat_home from public.categories where slug = 'home-living';
  select id into v_cat_apparel from public.categories where slug = 'apparel';
  select id into v_cat_wellness from public.categories where slug = 'wellness-care';

  -- Insert 2 test seller accounts in auth.users (trigger auto-creates profiles)
  insert into auth.users (id, email, raw_user_meta_data, aud, role, email_confirmed_at)
  values
    (
      v_seller_kuro,
      'kuro-demo@cartivo.local',
      '{"full_name":"Kuro Acoustics","requested_role":"seller","store_name":"Kuro Acoustics"}'::jsonb,
      'authenticated',
      'authenticated',
      now()
    ),
    (
      v_seller_nord,
      'nordic-demo@cartivo.local',
      '{"full_name":"Nordic Atelier","requested_role":"seller","store_name":"Nordic Atelier"}'::jsonb,
      'authenticated',
      'authenticated',
      now()
    )
  on conflict (id) do nothing;

  -- Mark test sellers verified with store descriptions
  update public.profiles
     set store_description = 'Studio-grade personal audio & cameras engineered for clarity.',
         is_verified_seller = true
   where id = v_seller_kuro;

  update public.profiles
     set store_description = 'Quiet architectural goods for home, wardrobe, and daily rituals.',
         is_verified_seller = true
   where id = v_seller_nord;

  -- Insert 9 real products linked to sellers & categories
  insert into public.products (
    seller_id, category_id, name, slug, short_description, description,
    price, compare_at_price, sku, stock_quantity, images, variants, specs,
    rating, review_count, is_featured, is_active
  )
  values
    (
      v_seller_kuro, v_cat_audio,
      'Kuro Studio Pro Wireless Headphones',
      'kuro-studio-pro-headphones',
      'Adaptive ANC over-ear headphones with 42-hour battery and spatial audio.',
      'Engineered for effortless clarity in transit or at your desk, the Kuro Studio Pro blends custom 45mm drivers with hybrid active noise cancellation and memory-foam ear cushions.',
      329.00, 389.00, 'KR-HP-042', 28,
      '["/images/product-headphones.png","/images/hero-marketplace.png"]'::jsonb,
      '[{"label":"Color","options":["Matte Black","Brushed Silver","Warm Stone"]}]'::jsonb,
      '{"Driver Size":"45mm Dynamic","Battery Life":"42 hours (ANC on)","Connectivity":"Bluetooth 5.4, USB-C, 3.5mm","Weight":"268 g"}'::jsonb,
      4.9, 342, true, true
    ),
    (
      v_seller_kuro, v_cat_audio,
      'Kuro M-Series Mirrorless Camera',
      'kuro-m-series-camera',
      'Compact 26MP APS-C retro mirrorless camera with tactile aluminum dials.',
      'Designed for creators who value physical intuition. Packs a 26.1MP sensor, 5-axis in-body stabilization, and 4K60 10-bit video inside a compact magnesium body.',
      1149.00, null, 'KR-CM-260', 9,
      '["/images/product-camera.png"]'::jsonb,
      '[{"label":"Kit","options":["Body Only","With 28mm f/2.8 Lens"]},{"label":"Finish","options":["Silver / Black","All Black"]}]'::jsonb,
      '{"Sensor":"26.1MP APS-C BSI CMOS","Stabilization":"5-axis IBIS","Video":"4K 60fps 10-bit","Weight":"412 g"}'::jsonb,
      4.9, 128, true, true
    ),
    (
      v_seller_nord, v_cat_watches,
      'Meridian Field Chronometer 39',
      'meridian-field-chronometer-39',
      'Brushed 316L steel automatic wristwatch with Italian saddle leather strap.',
      'A refined everyday dress-field watch featuring domed sapphire crystal, ivory matte dial, and a calibrated automatic movement inside a slim 9.6mm steel case.',
      275.00, null, 'MS-WT-039', 19,
      '["/images/product-watch.png","/images/hero-marketplace.png"]'::jsonb,
      '[{"label":"Strap","options":["Saddle Tan","Espresso","Charcoal Suede"]},{"label":"Case Size","options":["39mm","42mm"]}]'::jsonb,
      '{"Case":"316L Brushed Steel","Crystal":"Domed Sapphire AR","Movement":"Automatic (42h reserve)","Water Resistance":"5 ATM"}'::jsonb,
      4.8, 196, true, true
    ),
    (
      v_seller_nord, v_cat_watches,
      'Meridian Transit Pack 24L',
      'meridian-transit-pack-24l',
      'Weatherproof waxed-canvas commuter pack with suspended 16-inch laptop sleeve.',
      'Built for seamless transitions between studio, gym, and overnight flights with water-repellent waxed canvas and full-grain leather trim.',
      198.00, null, 'MS-BP-024', 32,
      '["/images/product-backpack.png"]'::jsonb,
      '[{"label":"Color","options":["Slate Charcoal","Deep Olive","Obsidian"]}]'::jsonb,
      '{"Capacity":"24 Liters","Material":"14oz Waxed Canvas","Laptop Fit":"Up to 16-inch","Weight":"1.15 kg"}'::jsonb,
      4.9, 418, true, true
    ),
    (
      v_seller_nord, v_cat_footwear,
      'Atelier Low-Top Court Sneakers',
      'atelier-low-top-sneakers',
      'Full-grain off-white leather sneakers with slate suede heel tabs.',
      'Hand-stitched in small batches with Italian full-grain calfskin, breathable cotton twill lining, and a stitched rubber cupsole.',
      168.00, 195.00, 'NA-SN-108', 46,
      '["/images/product-sneakers.png"]'::jsonb,
      '[{"label":"Size","options":["40","41","42","43","44","45"]},{"label":"Color","options":["Chalk / Slate","Pure White","Sand"]}]'::jsonb,
      '{"Upper":"Full-grain Italian leather","Sole":"Stitched rubber cupsole","Origin":"Crafted in Portugal"}'::jsonb,
      4.7, 254, true, true
    ),
    (
      v_seller_nord, v_cat_home,
      'Nordic Dome Brass Desk Lamp',
      'nordic-dome-brass-lamp',
      'Sculptural dimmable task lamp with matte cream steel shade and brushed brass stem.',
      'A calm architectural centerpiece for reading corners and workspaces with a stepless rotary dimmer built neatly into the solid base.',
      145.00, null, 'NA-LM-055', 15,
      '["/images/product-lamp.png"]'::jsonb,
      '[{"label":"Finish","options":["Cream / Brass","Slate / Nickel"]}]'::jsonb,
      '{"Light Source":"Integrated LED (2700K)","Dimming":"Stepless rotary dimmer","Height":"41 cm"}'::jsonb,
      4.8, 163, true, true
    ),
    (
      v_seller_nord, v_cat_home,
      'Atelier Gooseneck Pour-Over Kettle',
      'atelier-gooseneck-kettle',
      'Precision-temperature electric kettle in matte black with walnut handle.',
      'Dial in exact water temperature to the degree for pour-over coffee, matcha, or tea with PID hold for 60 minutes.',
      128.00, null, 'NA-KT-009', 41,
      '["/images/product-kettle.png"]'::jsonb,
      '[{"label":"Handle","options":["American Walnut","Matte Oak","Black Ash"]}]'::jsonb,
      '{"Capacity":"900 ml","Power":"1200W Quick-Heat","Temp Range":"40C - 100C (PID)"}'::jsonb,
      4.8, 311, true, true
    ),
    (
      v_seller_nord, v_cat_apparel,
      'Nordic Merino Ribbed Crewneck',
      'nordic-merino-crewneck',
      'Extra-fine 100% Australian merino wool sweater in deep slate charcoal.',
      'Knitted in a medium-gauge fisherman rib that regulates warmth naturally from crisp mornings to indoor layering.',
      136.00, 165.00, 'NA-AP-301', 52,
      '["/images/product-sweater.png"]'::jsonb,
      '[{"label":"Size","options":["XS","S","M","L","XL"]},{"label":"Color","options":["Charcoal Slate","Oatmeal","Navy"]}]'::jsonb,
      '{"Fabric":"100% Extra-Fine Merino Wool","Gauge":"7-gauge midweight knit","Fit":"Relaxed tailored fit"}'::jsonb,
      4.8, 174, true, true
    ),
    (
      v_seller_nord, v_cat_wellness,
      'Solis Renewal Serum & Cream Ritual',
      'solis-renewal-ritual-set',
      'Botanical niacinamide serum paired with a barrier-repair ceramide moisturizer.',
      'A streamlined two-step daily skincare ritual with cold-pressed botanical serum and fragrance-free refillable ceramic cream jar.',
      84.00, 102.00, 'SB-SK-012', 64,
      '["/images/product-skincare.png"]'::jsonb,
      '[{"label":"Skin Type","options":["All Skin Types","Sensitive","Dry / Dehydrated"]}]'::jsonb,
      '{"Serum Size":"30 ml Amber Glass","Cream Size":"50 ml Ceramic Jar","Formulation":"Vegan, Fragrance-Free"}'::jsonb,
      4.7, 287, true, true
    )
  on conflict (slug) do nothing;
end;
$$;
