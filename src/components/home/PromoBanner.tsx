import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";

export function PromoBanner() {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8 lg:pb-16">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Customer Spotlight Card */}
        <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-3xl bg-slate-950 p-8 text-white sm:p-10">
          <div className="relative z-10 max-w-sm space-y-3">
            <span className="inline-block rounded-full bg-blue-600/25 px-3 py-1 text-xs font-semibold text-blue-300">
              Seasonal Offer
            </span>
            <h3 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Save up to 20% on audio &amp; everyday carry.
            </h3>
            <p className="text-sm leading-relaxed text-slate-300">
              Use code <span className="font-mono font-semibold text-white">CARTIVO10</span>{" "}
              at cart checkout for an extra 10% off eligible orders.
            </p>
          </div>
          <div className="relative z-10 mt-6">
            <Link
              href="/products"
              className="inline-flex h-10.5 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-100"
            >
              Shop Featured Deals
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -bottom-12 h-64 w-64 rounded-full bg-blue-600/20 blur-3xl"
          />
        </div>

        {/* Seller Recruitment Card */}
        <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-3xl border border-slate-200 bg-[#f4f4f2] p-8 sm:p-10">
          <div className="max-w-sm space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-800 shadow-xs">
              <Store className="h-3.5 w-3.5 text-emerald-600" />
              Cartivo for Sellers
            </span>
            <h3 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Launch your storefront in minutes.
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Manage inventory, track orders, and reach high-intent buyers from one
              clean multi-vendor seller dashboard.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/register?role=seller"
              className="inline-flex h-10.5 items-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              Start Selling
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard/seller"
              className="inline-flex h-10.5 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
            >
              Preview Dashboard
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
