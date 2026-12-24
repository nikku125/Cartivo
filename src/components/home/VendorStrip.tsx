import Link from "next/link";
import { ArrowRight, ShieldCheck, Store } from "lucide-react";
import type { Vendor } from "@/types";

interface VendorStripProps {
  vendors: Vendor[];
}

export function VendorStrip({ vendors }: VendorStripProps) {
  return (
    <section
      id="vendors"
      className="mx-auto max-w-7xl scroll-mt-24 px-4 py-14 sm:px-6 lg:px-8 lg:py-20"
    >
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
            Multi-Vendor Ecosystem
          </p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Independent Sellers on Cartivo
          </h2>
        </div>
        <Link
          href="/dashboard/seller"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-blue-700"
        >
          Open Seller Dashboard
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {vendors.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {vendors.slice(0, 4).map((vendor) => (
            <Link
              key={vendor.id}
              href={`/products?vendor=${vendor.slug}`}
              className="group flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs"
                  style={{ backgroundColor: vendor.accentColor }}
                >
                  {vendor.initials}
                </div>
                {vendor.verified && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified
                  </span>
                )}
              </div>

              <h3 className="text-base font-bold text-slate-950 transition-colors group-hover:text-blue-700">
                {vendor.name}
              </h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">
                {vendor.tagline}
              </p>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                <span className="font-semibold text-slate-800">
                  {vendor.productCount}{" "}
                  {vendor.productCount === 1 ? "product" : "products"}
                </span>
                <span>Joined {vendor.joinedYear}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-[#f7f7f5] p-8 sm:flex-row">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-950 text-white">
              <Store className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-950">
                Become the first verified seller on Cartivo
              </h3>
              <p className="text-sm text-slate-600">
                Register a Seller account to list products and start receiving
                orders directly.
              </p>
            </div>
          </div>
          <Link
            href="/register?role=seller"
            className="inline-flex h-10.5 shrink-0 items-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Open a Storefront
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </section>
  );
}
