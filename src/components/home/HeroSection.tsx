import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkles, Star } from "lucide-react";

export function HeroSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 pt-5 pb-10 sm:px-6 lg:px-8 lg:pt-8 lg:pb-14">
      <div className="relative overflow-hidden rounded-3xl bg-[#ebeae5]">
        {/* Background Editorial Image */}
        <img
          src="/images/hero-marketplace.png"
          alt="Curated Cartivo multi-vendor essentials"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        {/* Subtle readability scrim on the left */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#f7f7f5]/95 via-[#f7f7f5]/82 to-[#f7f7f5]/10 sm:from-[#f7f7f5]/95 sm:via-[#f7f7f5]/70 sm:to-transparent"
        />

        <div className="relative grid min-h-[460px] items-center px-6 py-12 sm:px-10 md:min-h-[520px] lg:grid-cols-12 lg:px-14 lg:py-16">
          <div className="max-w-xl space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-900/10 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-xs backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span>Multi-Vendor Marketplace · Winter Edit 2026</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-[56px] lg:leading-[1.06]">
              Thoughtful goods from independent makers.
            </h1>

            <p className="max-w-lg text-base leading-relaxed text-slate-700 sm:text-lg">
              Shop audio, apparel, home objects, and daily gear from verified
              boutique sellers worldwide — all with one unified Cartivo checkout.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/products"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800"
              >
                Explore Marketplace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register?role=seller"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300/90 bg-white/90 px-6 text-sm font-semibold text-slate-900 backdrop-blur-sm transition-all hover:bg-white hover:border-slate-400"
              >
                Become a Seller
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                120+ Verified Stores
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                4.8 / 5 Customer Rating
              </span>
              <span>Free returns within 30 days</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
