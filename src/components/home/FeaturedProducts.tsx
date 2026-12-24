"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Package, Store } from "lucide-react";
import { ProductCard } from "@/components/product/ProductCard";
import { cn } from "@/lib/utils";
import type { Category, Product } from "@/types";

interface FeaturedProductsProps {
  categories: Category[];
  products: Product[];
}

export function FeaturedProducts({
  categories,
  products,
}: FeaturedProductsProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>("all");

  const filteredProducts = useMemo(() => {
    if (selectedSlug === "all") return products.slice(0, 8);
    return products.filter((p) => p.categorySlug === selectedSlug);
  }, [selectedSlug, products]);

  return (
    <section className="border-y border-slate-100 bg-[#f7f7f5]/70 py-14 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
              Live Marketplace Catalog
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Curated Marketplace Picks
            </h2>
          </div>

          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedSlug("all")}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors",
                selectedSlug === "all"
                  ? "bg-slate-950 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-950"
              )}
            >
              All Picks
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedSlug(cat.slug)}
                className={cn(
                  "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors",
                  selectedSlug === cat.slug
                    ? "bg-slate-950 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-950"
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {filteredProducts.length > 0 ? (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            <div className="mt-10 flex justify-center">
              <Link
                href="/products"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-950 transition-all hover:border-slate-950 hover:bg-slate-950 hover:text-white"
              >
                View All Products
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f4f4f2] text-slate-400">
              <Package className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-950">
              {products.length === 0
                ? "No products published yet"
                : "No products in this category yet"}
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-500">
              {products.length === 0
                ? "Products added by sellers in the Seller Dashboard appear live here from Supabase."
                : "Try another category or publish a new listing from the Seller Dashboard."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/register?role=seller"
                className="inline-flex h-10.5 items-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Store className="h-4 w-4" />
                Register as Seller
              </Link>
              <Link
                href="/dashboard/seller"
                className="inline-flex h-10.5 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                Seller Dashboard
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
