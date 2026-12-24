import { Suspense } from "react";
import { ProductListingClient } from "@/components/product/ProductListingClient";
import { fetchStorefrontCatalog } from "@/lib/catalog/queries";

export const metadata = {
  title: "Shop All Products",
};

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const { products, categories, vendors } = await fetchStorefrontCatalog();

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200" />
        </div>
      }
    >
      <ProductListingClient
        products={products}
        categories={categories}
        vendors={vendors}
      />
    </Suspense>
  );
}
