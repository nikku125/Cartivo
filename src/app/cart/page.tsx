import { Suspense } from "react";
import { CartClient } from "@/components/cart/CartClient";

export const metadata = {
  title: "Shopping Cart",
};

export default function CartPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="h-10 w-56 animate-pulse rounded-xl bg-slate-200" />
        </div>
      }
    >
      <CartClient />
    </Suspense>
  );
}
