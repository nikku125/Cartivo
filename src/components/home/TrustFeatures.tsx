"use client";

import { CreditCard, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { useCurrency } from "@/context/CurrencyContext";

export function TrustFeatures() {
  const { format } = useCurrency();
  const FEATURES = [
    {
      icon: Truck,
      title: "Fast Unified Shipping",
      description: `Free express shipping on orders over ${format(150)}, tracked from each vendor.`,
    },
    {
      icon: ShieldCheck,
      title: "Verified Sellers Only",
      description: "Every merchant on Cartivo is vetted for quality and fulfillment speed.",
    },
    {
      icon: RotateCcw,
      title: "30-Day Easy Returns",
      description: "Simple return requests across every vendor directly from your dashboard.",
    },
    {
      icon: CreditCard,
      title: "Protected Checkout",
      description: "Encrypted multi-vendor payments with full buyer purchase protection.",
    },
  ];
  return (
    <section className="border-t border-slate-200/80 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f4f4f2] text-slate-950">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-950">
                    {feature.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {feature.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
