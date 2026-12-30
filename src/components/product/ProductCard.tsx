"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, ShieldCheck, ShoppingBag, Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { RatingStars } from "@/components/product/RatingStars";
import { cn, formatCurrency, getDiscountPercent } from "@/lib/utils";
import type { Product } from "@/types";

interface ProductCardProps {
  product: Product;
  className?: string;
}

export function ProductCard({ product, className }: ProductCardProps) {
  const router = useRouter();
  const { user, ensureSession } = useAuth();
  const { addToCart, toggleWishlist, isWishlisted } = useCart();
  const { showToast } = useToast();
  const saved = isWishlisted(product.id);
  const discount = getDiscountPercent(product.price, product.compareAtPrice);
  const sellerName = product.vendor?.name ?? "Cartivo Seller";
  const sellerVerified = product.vendor?.verified ?? false;
  const outOfStock = product.stock <= 0;

  const requireLogin = (nextPath: string) => {
    showToast("Please sign in or register to continue.", "info");
    router.push(`/login?next=${encodeURIComponent(nextPath)}`);
  };

  const handleAddToCart = async () => {
    const activeUser = user ?? (await ensureSession());
    if (!activeUser) {
      requireLogin(`/products/${product.slug}`);
      return;
    }
    void addToCart(product, 1);
  };

  const handleBuyNow = async () => {
    const checkoutUrl = `/checkout?mode=buy&product=${encodeURIComponent(product.slug)}&qty=1`;
    const activeUser = await ensureSession();
    if (!activeUser) {
      requireLogin(checkoutUrl);
      return;
    }
    router.push(checkoutUrl);
  };

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_32px_rgba(15,23,42,0.06)]",
        className
      )}
    >
      {/* Image area */}
      <div className="relative aspect-square overflow-hidden border-b border-slate-100 bg-white">
        <Link href={`/products/${product.slug}`} className="block h-full w-full">
          <img
            src={product.images[0]}
            alt={product.name}
            className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
          />
        </Link>

        {/* Badges */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
          {outOfStock ? (
            <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
              Out of Stock
            </span>
          ) : (
            discount > 0 && (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                -{discount}%
              </span>
            )
          )}
          {!outOfStock && product.badge && product.badge !== "Sale" && (
            <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-slate-900 shadow-xs backdrop-blur-sm">
              {product.badge}
            </span>
          )}
        </div>

        {/* Wishlist Button */}
        <button
          type="button"
          onClick={() => toggleWishlist(product.id, product)}
          aria-label={
            saved
              ? `Remove ${product.name} from wishlist`
              : `Save ${product.name} to wishlist`
          }
          className={cn(
            "absolute top-3 right-3 flex h-8.5 w-8.5 items-center justify-center rounded-full bg-white/95 shadow-xs backdrop-blur-sm transition-all hover:scale-105",
            saved ? "text-rose-500" : "text-slate-500 hover:text-slate-950"
          )}
        >
          <Heart className={cn("h-4 w-4", saved && "fill-rose-500")} />
        </button>
      </div>

      {/* Info area */}
      <div className="flex flex-1 flex-col p-4">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-medium text-slate-500">
            {sellerName}
            {sellerVerified && (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" />
            )}
          </span>
          <span className="shrink-0 text-[11px] text-slate-400">
            {product.category}
          </span>
        </div>

        <Link
          href={`/products/${product.slug}`}
          className="mb-1.5 line-clamp-2 text-[15px] font-semibold leading-snug text-slate-950 transition-colors hover:text-blue-700"
        >
          {product.name}
        </Link>

        <RatingStars
          rating={product.rating}
          reviewCount={product.reviewCount}
          className="mb-3"
        />

        <div className="mt-auto space-y-3 border-t border-slate-100 pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-bold text-slate-950">
                {formatCurrency(product.price)}
              </span>
              {product.compareAtPrice && (
                <span className="text-xs text-slate-400 line-through">
                  {formatCurrency(product.compareAtPrice)}
                </span>
              )}
            </div>
            {product.stock > 0 && product.stock <= 5 && (
              <span className="text-[11px] font-semibold text-amber-700">
                Only {product.stock} left
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={outOfStock}
              onClick={handleAddToCart}
              className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-950 transition-colors hover:border-slate-950 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Add to Cart</span>
            </button>
            <button
              type="button"
              disabled={outOfStock}
              onClick={handleBuyNow}
              className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-950 px-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 active:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Buy Now</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
