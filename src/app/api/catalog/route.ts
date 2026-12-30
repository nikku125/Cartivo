import { NextResponse, type NextRequest } from "next/server";
import {
  fetchProductBySlug,
  fetchPublicCategories,
  fetchStorefrontCatalog,
} from "@/lib/catalog/queries";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope")?.trim() ?? "";
    const slug = searchParams.get("slug")?.trim() ?? "";
    const q = searchParams.get("q")?.trim().toLowerCase() ?? "";
    const category = searchParams.get("category")?.trim() ?? "";

    // Lightweight endpoint for Navbar categories (avoids sending full product catalog)
    if (scope === "categories") {
      const categories = await fetchPublicCategories();
      return NextResponse.json(
        { categories },
        {
          headers: {
            "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
          },
        }
      );
    }

    // Single-product lookup for Buy Now checkout (avoids downloading entire catalog)
    if (slug) {
      const result = await fetchProductBySlug(slug);
      return NextResponse.json(
        { product: result?.product ?? null, vendor: result?.vendor ?? null },
        {
          headers: {
            "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60",
          },
        }
      );
    }

    const { categories, products, vendors } = await fetchStorefrontCatalog();

    let filtered = products;
    if (q) {
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.vendor?.name ?? "").toLowerCase().includes(q)
      );
    }
    if (category && category !== "all") {
      filtered = filtered.filter((p) => p.categorySlug === category);
    }

    return NextResponse.json(
      {
        categories,
        products: filtered,
        vendors,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load catalog." },
      { status: 500 }
    );
  }
}
