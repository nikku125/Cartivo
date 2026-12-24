"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useToast } from "@/components/ui/Toast";

export function Footer() {
  const pathname = usePathname();
  const { showToast } = useToast();
  const [email, setEmail] = useState("");

  if (pathname.startsWith("/dashboard") || pathname === "/login" || pathname === "/register") {
    return null;
  }

  const handleSubscribe = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    showToast("Subscribed to Cartivo weekly drops & vendor offers!");
    setEmail("");
  };

  return (
    <footer className="border-t border-slate-200 bg-[#0b1120] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-12">
          {/* Brand & Newsletter */}
          <div className="lg:col-span-4 space-y-5">
            <Logo inverted />
            <p className="max-w-sm text-sm leading-relaxed text-slate-400">
              Cartivo connects discerning shoppers with independent, verified brands
              worldwide. Curated design, transparent sellers, and effortless checkout.
            </p>
            <form onSubmit={handleSubscribe} className="max-w-sm space-y-2.5">
              <label
                htmlFor="footer-newsletter"
                className="block text-xs font-semibold tracking-wider text-slate-200 uppercase"
              >
                Get weekly vendor drops
              </label>
              <div className="flex gap-2">
                <input
                  id="footer-newsletter"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-10 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Subscribe to newsletter"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
                >
                  Join
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>

          {/* Link Columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8 lg:pl-8">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wider text-white uppercase">
                Marketplace
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <Link href="/products" className="hover:text-white transition-colors">
                    All Products
                  </Link>
                </li>
                <li>
                  <Link href="/categories" className="hover:text-white transition-colors">
                    Categories
                  </Link>
                </li>
                <li>
                  <Link href="/products?sort=rating" className="hover:text-white transition-colors">
                    Top Rated
                  </Link>
                </li>
                <li>
                  <Link href="/cart" className="hover:text-white transition-colors">
                    Shopping Cart
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wider text-white uppercase">
                For Customers
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <Link href="/dashboard/customer" className="hover:text-white transition-colors">
                    Customer Dashboard
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard/customer?tab=orders" className="hover:text-white transition-colors">
                    Order Tracking
                  </Link>
                </li>
                <li>
                  <Link href="/wishlist" className="hover:text-white transition-colors">
                    Saved Wishlist
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="hover:text-white transition-colors">
                    Sign In
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wider text-white uppercase">
                For Sellers
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <Link href="/dashboard/seller" className="hover:text-white transition-colors">
                    Seller Dashboard
                  </Link>
                </li>
                <li>
                  <Link href="/register?role=seller" className="hover:text-white transition-colors">
                    Open a Storefront
                  </Link>
                </li>
                <li>
                  <Link href="/#vendors" className="hover:text-white transition-colors">
                    Featured Vendors
                  </Link>
                </li>
                <li>
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified Seller Program
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-slate-800 pt-8 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Cartivo Inc. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-5">
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
            <span>Seller Agreement</span>
            <span>Multi-Vendor Ready</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
