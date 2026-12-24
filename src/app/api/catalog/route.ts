import { NextResponse, type NextRequest } from "next/server";
import { fetchStorefrontCatalog } from "@/lib/catalog/queries";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim().toLowerCase() ?? "";
    const category = searchParams.get("category")?.trim() ?? "";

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

    return NextResponse.json({
      categories,
      products: filtered,
      vendors,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load catalog." },
      { status: 500 }
    );
  }
}
