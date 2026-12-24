import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Category } from "@/types";

interface CategoryGridProps {
  categories: Category[];
}

export function CategoryGrid({ categories }: CategoryGridProps) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
            Browse by Department
          </p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Shop by Category
          </h2>
        </div>
        <Link
          href="/categories"
          className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 transition-colors hover:text-blue-700"
        >
          All categories
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/products?category=${category.slug}`}
            className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
          >
            <div className="relative aspect-square overflow-hidden bg-[#f4f4f2]">
              <img
                src={category.image}
                alt={category.name}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </div>
            <div className="p-3.5 text-center">
              <h3 className="text-sm font-semibold text-slate-950 transition-colors group-hover:text-blue-700">
                {category.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {category.productCount}{" "}
                {category.productCount === 1 ? "item" : "items"}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
