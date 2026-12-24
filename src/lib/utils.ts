import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  formatMoney,
  getActiveDisplayCurrency,
  isCurrencyCode,
} from "@/lib/currency";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Automatically converts & formats base USD catalog prices into the user's
 * detected/selected local currency (e.g. INR ₹2,13,360 for Indian phone/email/timezone).
 * If an explicit non-USD currency is passed (e.g. "INR"), formats directly in that currency.
 */
export function formatCurrency(amount: number, explicitCurrency?: string) {
  if (explicitCurrency && explicitCurrency.toUpperCase() !== "USD" && isCurrencyCode(explicitCurrency.toUpperCase())) {
    const code = explicitCurrency.toUpperCase();
    if (isCurrencyCode(code)) {
      return formatMoney(amount, code, code);
    }
  }
  return formatMoney(amount, getActiveDisplayCurrency(), "USD");
}

export function getDiscountPercent(price: number, compareAtPrice?: number) {
  if (!compareAtPrice || compareAtPrice <= price) return 0;
  return Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
}
