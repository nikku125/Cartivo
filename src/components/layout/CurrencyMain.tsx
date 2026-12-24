"use client";

import type { ReactNode } from "react";
import { useCurrency } from "@/context/CurrencyContext";

/**
 * Re-keys page content cleanly when the active currency changes so every
 * formatCurrency() price (including deeply nested cards & tables) updates instantly
 * without remounting AuthProvider, CartProvider, or Navbar.
 */
export function CurrencyMain({ children }: { children: ReactNode }) {
  const { currency } = useCurrency();
  return (
    <main key={currency} className="flex-1">
      {children}
    </main>
  );
}
