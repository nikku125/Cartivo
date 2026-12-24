"use client";

import { Suspense } from "react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";

export default function CheckoutPage() {
  return (
    <TabAuthGuard>
      {() => (
        <Suspense
          fallback={
            <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
              <div className="h-12 w-64 animate-pulse rounded-xl bg-slate-200" />
            </div>
          }
        >
          <CheckoutClient />
        </Suspense>
      )}
    </TabAuthGuard>
  );
}
