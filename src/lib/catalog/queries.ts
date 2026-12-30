import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/server";
import type { Category, Product, Vendor } from "@/types";
import type { Tables } from "@/types/database";

type DbCategory = Tables<"categories">;
type DbProduct = Tables<"products">;

export interface PublicSellerRow {
  id: string;
  store_name: string;
  store_slug: string;
  store_description: string | null;
  is_verified_seller: boolean;
  created_at: string;
}

const ACCENT_COLORS = ["#0F172A", "#1E3A8A", "#065F46", "#92400E", "#3730A3"];

export function mapDbCategory(row: DbCategory, productCount = 0): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? "",
    productCount,
    image: row.image_url ?? "/images/product-headphones.png",
  };
}

export function mapPublicSeller(row: PublicSellerRow, idx = 0): Vendor {
  const name = row.store_name || "Cartivo Seller";
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return {
    id: row.id,
    name,
    slug: row.store_slug,
    tagline: row.store_description ?? "Independent seller on Cartivo.",
    rating: 4.8,
    reviewCount: 0,
    productCount: 0,
    verified: row.is_verified_seller,
    location: "Cartivo Marketplace",
    initials: initials || "CS",
    accentColor: ACCENT_COLORS[idx % ACCENT_COLORS.length],
    joinedYear: new Date(row.created_at).getFullYear(),
    responseTime: "< 2 hrs",
  };
}

export function mapDbProduct(
  row: DbProduct,
  categoryMap: Map<string, DbCategory>,
  vendorMap: Map<string, Vendor>
): Product {
  const cat = row.category_id ? categoryMap.get(row.category_id) : undefined;
  const images = Array.isArray(row.images)
    ? row.images.filter((u): u is string => typeof u === "string" && u.length > 0)
    : [];
  const rawSpecs =
    row.specs && typeof row.specs === "object" && !Array.isArray(row.specs)
      ? (row.specs as Record<string, unknown>)
      : {};
  const specs: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawSpecs)) {
    specs[k] = String(v);
  }
  const rawVariants = Array.isArray(row.variants)
    ? (row.variants as Array<{ label?: string; options?: string[] }>)
        .filter((v) => v && typeof v.label === "string" && Array.isArray(v.options))
        .map((v) => ({ label: v.label!, options: v.options! }))
    : undefined;

  const badge: Product["badge"] =
    row.compare_at_price && Number(row.compare_at_price) > Number(row.price)
      ? "Sale"
      : row.is_featured
      ? "Top Rated"
      : undefined;

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    shortDescription: row.short_description ?? "",
    description: row.description ?? row.short_description ?? "",
    price: Number(row.price),
    compareAtPrice:
      row.compare_at_price !== null ? Number(row.compare_at_price) : undefined,
    category: cat?.name ?? "General",
    categorySlug: cat?.slug ?? "all",
    vendorId: row.seller_id,
    vendor: vendorMap.get(row.seller_id),
    images: images.length > 0 ? images : ["/images/product-headphones.png"],
    rating: Number(row.rating ?? 0),
    reviewCount: Number(row.review_count ?? 0),
    stock: row.stock_quantity,
    sku: row.sku ?? row.slug.toUpperCase(),
    featured: row.is_featured,
    badge,
    variants: rawVariants && rawVariants.length > 0 ? rawVariants : undefined,
    specs,
    reviews: [],
  };
}

const loadStorefrontCatalogCached = unstable_cache(
  async () => {
    const supabase = createPublicClient();

    const [catsRes, prodsRes, sellersRes] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("products")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false }),
      supabase.rpc("get_public_sellers"),
    ]);

    const rawCats = catsRes.data ?? [];
    const rawProds = prodsRes.data ?? [];
    const rawSellers = (sellersRes.data ?? []) as PublicSellerRow[];

    const catMap = new Map(rawCats.map((c) => [c.id, c]));
    const countByCat = new Map<string, number>();
    const countBySeller = new Map<string, number>();

    for (const p of rawProds) {
      if (p.category_id) {
        countByCat.set(p.category_id, (countByCat.get(p.category_id) ?? 0) + 1);
      }
      countBySeller.set(p.seller_id, (countBySeller.get(p.seller_id) ?? 0) + 1);
    }

    const vendors = rawSellers.map((s, idx) => ({
      ...mapPublicSeller(s, idx),
      productCount: countBySeller.get(s.id) ?? 0,
    }));
    const vendorMap = new Map(vendors.map((v) => [v.id, v]));

    const categories = rawCats.map((c) =>
      mapDbCategory(c, countByCat.get(c.id) ?? 0)
    );
    const products = rawProds.map((p) => mapDbProduct(p, catMap, vendorMap));

    return { categories, products, vendors };
  },
  ["storefront-catalog-v1"],
  { revalidate: 30, tags: ["catalog"] }
);

export const fetchStorefrontCatalog = cache(async () => {
  return loadStorefrontCatalogCached();
});

export const fetchPublicCategories = cache(async () => {
  const { categories } = await fetchStorefrontCatalog();
  return categories;
});

function fallbackVendor(vendorId: string): Vendor {
  return {
    id: vendorId,
    name: "Cartivo Seller",
    slug: vendorId.slice(0, 8),
    tagline: "Independent verified seller on Cartivo.",
    rating: 4.8,
    reviewCount: 0,
    productCount: 1,
    verified: false,
    location: "Cartivo Marketplace",
    initials: "CS",
    accentColor: "#0F172A",
    joinedYear: new Date().getFullYear(),
    responseTime: "< 2 hrs",
  };
}

export const fetchProductBySlug = cache(async (slug: string) => {
  const { categories, products, vendors } = await fetchStorefrontCatalog();
  let product = products.find((p) => p.slug === slug);

  // Fallback direct lookup so newly published products open immediately even inside the 30s cache window
  if (!product) {
    const supabase = createPublicClient();
    const { data: row } = await supabase
      .from("products")
      .select("*")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();

    if (!row) return null;

    const catMap = new Map<string, DbCategory>(
      categories.map((c) => [
        c.id,
        {
          id: c.id,
          name: c.name,
          slug: c.slug,
          description: c.description,
          image_url: c.image,
          parent_id: null,
          is_active: true,
          sort_order: 0,
          created_at: "",
          updated_at: "",
        },
      ])
    );
    const vendorMap = new Map(vendors.map((v) => [v.id, v]));
    product = mapDbProduct(row, catMap, vendorMap);
  }

  const vendor =
    vendors.find((v) => v.id === product.vendorId) ??
    fallbackVendor(product.vendorId);

  const relatedProducts = products
    .filter((p) => p.id !== product.id)
    .slice(0, 4);

  return { product, vendor, relatedProducts, categories };
});
