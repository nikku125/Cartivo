import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { fetchStorefrontCatalog } from "@/lib/catalog/queries";

export const metadata = {
  title: "Categories",
};

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const { categories } = await fetchStorefrontCatalog();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="mb-10 max-w-2xl">
        <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
          Departments
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
          Explore Categories
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Every Cartivo department loads live from Supabase and is curated from
          independent sellers.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/products?category=${category.slug}`}
            className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg"
          >
            <div className="relative aspect-[4/3] overflow-hidden bg-[#f4f4f2]">
              <img
                src={category.image}
                alt={category.name}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <span className="absolute top-4 right-4 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-slate-900 shadow-xs backdrop-blur-sm">
                {category.productCount}{" "}
                {category.productCount === 1 ? "item" : "items"}
              </span>
            </div>
            <div className="flex flex-1 flex-col p-6">
              <h2 className="text-xl font-bold text-slate-950 transition-colors group-hover:text-blue-700">
                {category.name}
              </h2>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">
                {category.description}
              </p>
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-semibold text-slate-950">
                <span className="text-xs font-medium text-slate-500">
                  Live in catalog
                </span>
                <span className="inline-flex items-center gap-1 group-hover:text-blue-700">
                  Browse
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
