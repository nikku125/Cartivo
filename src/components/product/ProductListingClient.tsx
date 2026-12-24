"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Package, Search, SlidersHorizontal, Store, X } from "lucide-react";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/Button";
import { cn, formatCurrency } from "@/lib/utils";
import type { Category, Product, Vendor } from "@/types";

type SortOption = "featured" | "price-asc" | "price-desc" | "rating" | "newest";

interface ProductListingClientProps {
  products: Product[];
  categories: Category[];
  vendors: Vendor[];
}

export function ProductListingClient({
  products,
  categories,
  vendors,
}: ProductListingClientProps) {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const initialCategory = searchParams.get("category") ?? "all";
  const initialVendor = searchParams.get("vendor") ?? "all";
  const initialSort = (searchParams.get("sort") as SortOption) || "newest";

  const priceCeiling = useMemo(() => {
    const highest = Math.max(
      500,
      ...products.map((p) => Math.ceil(p.price / 50) * 50)
    );
    return highest;
  }, [products]);

  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedVendor, setSelectedVendor] = useState(initialVendor);
  const [minPrice, setMinPrice] = useState<string>("");
  const [maxPrice, setMaxPrice] = useState<number>(priceCeiling);
  const [sortBy, setSortBy] = useState<SortOption>(initialSort);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    setQuery(searchParams.get("q") ?? "");
    setSelectedCategory(searchParams.get("category") ?? "all");
    setSelectedVendor(searchParams.get("vendor") ?? "all");
    setSortBy((searchParams.get("sort") as SortOption) || "newest");
  }, [searchParams]);

  useEffect(() => {
    setMaxPrice(priceCeiling);
  }, [priceCeiling]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const minVal = minPrice.trim() ? Number(minPrice) : 0;

    const list = products.filter((product) => {
      const sellerName = product.vendor?.name ?? "";
      const sellerSlug = product.vendor?.slug ?? "";
      const matchesQuery =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.shortDescription.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        sellerName.toLowerCase().includes(q);

      const matchesCategory =
        selectedCategory === "all" || product.categorySlug === selectedCategory;

      const matchesVendor =
        selectedVendor === "all" || sellerSlug === selectedVendor;

      const matchesPrice = product.price >= minVal && product.price <= maxPrice;

      return matchesQuery && matchesCategory && matchesVendor && matchesPrice;
    });

    switch (sortBy) {
      case "price-asc":
        return [...list].sort((a, b) => a.price - b.price);
      case "price-desc":
        return [...list].sort((a, b) => b.price - a.price);
      case "rating":
        return [...list].sort((a, b) => b.rating - a.rating);
      case "featured":
        return [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
      default:
        return list;
    }
  }, [products, query, selectedCategory, selectedVendor, minPrice, maxPrice, sortBy]);

  const activeFilterCount =
    (selectedCategory !== "all" ? 1 : 0) +
    (selectedVendor !== "all" ? 1 : 0) +
    (maxPrice < priceCeiling ? 1 : 0) +
    (minPrice.trim() ? 1 : 0) +
    (query.trim() ? 1 : 0);

  const resetFilters = () => {
    setQuery("");
    setSelectedCategory("all");
    setSelectedVendor("all");
    setMinPrice("");
    setMaxPrice(priceCeiling);
    setSortBy("newest");
  };

  const filterPanel = (
    <div className="space-y-7">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-950">Filters</h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Reset all ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Category Filter */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Category
        </h3>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors",
              selectedCategory === "all"
                ? "bg-slate-950 font-semibold text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
            )}
          >
            <span>All Categories</span>
            <span className="text-xs opacity-70">{products.length}</span>
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors",
                selectedCategory === cat.slug
                  ? "bg-slate-950 font-semibold text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              )}
            >
              <span>{cat.name}</span>
              <span className="text-xs opacity-70">{cat.productCount}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Vendor Filter */}
      {vendors.length > 0 && (
        <div className="space-y-2.5 border-t border-slate-100 pt-6">
          <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Seller / Store
          </h3>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setSelectedVendor("all")}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors",
                selectedVendor === "all"
                  ? "bg-slate-950 font-semibold text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              )}
            >
              <span>All Sellers</span>
            </button>
            {vendors.map((vendor) => (
              <button
                key={vendor.id}
                type="button"
                onClick={() => setSelectedVendor(vendor.slug)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors",
                  selectedVendor === vendor.slug
                    ? "bg-slate-950 font-semibold text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                )}
              >
                <span className="truncate">{vendor.name}</span>
                <span className="text-xs opacity-70">{vendor.productCount}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Price Filter */}
      <div className="space-y-3 border-t border-slate-100 pt-6">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Price Range
          </h3>
          <span className="text-sm font-bold text-slate-950">Up to ${maxPrice}</span>
        </div>
        <input
          type="number"
          min="0"
          placeholder="Min price ($)"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-950 focus:border-slate-900 focus:outline-none"
        />
        <input
          type="range"
          min={0}
          max={priceCeiling}
          step={10}
          value={maxPrice}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
          aria-label="Maximum price filter"
          className="w-full accent-slate-950"
        />
        <div className="flex justify-between text-[11px] text-slate-400">
          <span>{formatCurrency(0)}</span>
          <span>{formatCurrency(priceCeiling)}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
            Cartivo Live Catalog
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-950">
            All Products
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Showing <strong className="text-slate-900">{filtered.length}</strong> of{" "}
            {products.length} products loaded directly from Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products by name..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-950 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort products"
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            <option value="newest">Sort: Newest</option>
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Highest Rated</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setMobileFiltersOpen(true)}
            className="h-10 lg:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""}
          </Button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="flex flex-col gap-8 lg:flex-row">
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5">
            {filterPanel}
          </div>
        </aside>

        {mobileFiltersOpen && (
          <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
              onClick={() => setMobileFiltersOpen(false)}
            />
            <div className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-bold text-slate-950">Filter Catalog</h2>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label="Close filters"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5">{filterPanel}</div>
              <div className="border-t border-slate-200 p-4">
                <Button
                  className="w-full"
                  onClick={() => setMobileFiltersOpen(false)}
                >
                  Show {filtered.length} Results
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 space-y-5">
          {activeFilterCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-400"
                >
                  Search: &ldquo;{query.trim()}&rdquo;
                  <X className="h-3 w-3" />
                </button>
              )}
              {selectedCategory !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-400"
                >
                  {categories.find((c) => c.slug === selectedCategory)?.name ?? selectedCategory}
                  <X className="h-3 w-3" />
                </button>
              )}
              {selectedVendor !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedVendor("all")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-400"
                >
                  {vendors.find((v) => v.slug === selectedVendor)?.name ?? selectedVendor}
                  <X className="h-3 w-3" />
                </button>
              )}
              {minPrice.trim() && (
                <button
                  type="button"
                  onClick={() => setMinPrice("")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-400"
                >
                  Min ${minPrice}
                  <X className="h-3 w-3" />
                </button>
              )}
              {maxPrice < priceCeiling && (
                <button
                  type="button"
                  onClick={() => setMaxPrice(priceCeiling)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-400"
                >
                  Under ${maxPrice}
                  <X className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={resetFilters}
                className="px-1 text-xs font-semibold text-blue-700 hover:underline"
              >
                Clear all
              </button>
            </div>
          )}

          {filtered.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-[#f7f7f5] px-6 py-20 text-center">
              <Package className="mb-3 h-9 w-9 text-slate-300" />
              <p className="text-lg font-bold text-slate-950">
                {products.length === 0
                  ? "No products in Supabase yet"
                  : "No matching products"}
              </p>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                {products.length === 0
                  ? "Register as a Seller and add products in the Seller Dashboard to populate the live marketplace."
                  : "Try clearing your filters or searching a different product name."}
              </p>
              {products.length === 0 ? (
                <Link
                  href="/register?role=seller"
                  className="mt-5 inline-flex h-10.5 items-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Store className="h-4 w-4" />
                  Open Seller Account
                </Link>
              ) : (
                <Button variant="primary" className="mt-5" onClick={resetFilters}>
                  Clear All Filters
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
