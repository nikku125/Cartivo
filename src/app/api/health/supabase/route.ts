import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();

    // Safe read-only check against public tables (uses publishable key + RLS)
    const [categoriesRes, productsRes] = await Promise.all([
      supabase.from("categories").select("id", { count: "exact", head: true }),
      supabase.from("products").select("id", { count: "exact", head: true }),
    ]);

    const error = categoriesRes.error ?? productsRes.error;
    if (error) {
      return NextResponse.json(
        {
          ok: false,
          connected: false,
          error: error.message,
          code: error.code,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      connected: true,
      projectUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      tablesChecked: ["categories", "products"],
      counts: {
        categories: categoriesRes.count ?? 0,
        products: productsRes.count ?? 0,
      },
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        error: err instanceof Error ? err.message : "Unknown connection error",
      },
      { status: 500 }
    );
  }
}
