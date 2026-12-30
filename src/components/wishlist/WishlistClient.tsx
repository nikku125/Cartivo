"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Heart,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Zap,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { RatingStars } from "@/components/product/RatingStars";
import { Button } from "@/components/ui/Button";
import { formatCurrency } from "@/lib/utils";

export function WishlistClient() {
  const router = useRouter();
  const { user, ensureSession } = useAuth();
  const { showToast } = useToast();
  const { wishlistProducts: savedProducts, toggleWishlist, addToCart } = useCart();

  const handleMoveAllToCart = () => {
    if (!user) {
      showToast("Please sign in or register to continue.", "info");
      router.push("/login?next=/wishlist");
      return;
    }
    savedProducts.forEach((product) => addToCart(product, 1));
  };

  if (savedProducts.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6 lg:px-8">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-400">
          <Heart className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">
          Your wishlist is empty
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Tap the heart icon on any product to save it here while you compare
          styles and sellers.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Explore Products
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/categories"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Browse Categories
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-rose-600 uppercase">
            Saved Items
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-950">
            My Wishlist
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {savedProducts.length}{" "}
            {savedProducts.length === 1 ? "product" : "products"} saved for later.
          </p>
        </div>
        <Button onClick={handleMoveAllToCart}>
          <ShoppingBag className="h-4 w-4" />
          Add All to Cart
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {savedProducts.map((product) => {
          const sellerName = product.vendor?.name ?? "Cartivo Seller";
          const sellerVerified = product.vendor?.verified ?? false;
          return (
            <article
              key={product.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all hover:border-slate-300 hover:shadow-md"
            >
              <div className="relative aspect-square overflow-hidden border-b border-slate-100 bg-white">
                <Link
                  href={`/products/${product.slug}`}
                  className="block h-full w-full"
                >
                  <img
                    src={product.images[0]}
                    alt={product.name}
                    className="h-full w-full object-contain transition-transform duration-500 hover:scale-105"
                  />
                </Link>
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id, product)}
                  aria-label={`Remove ${product.name} from wishlist`}
                  className="absolute top-3 right-3 flex h-8.5 w-8.5 items-center justify-center rounded-full bg-white/95 text-slate-500 shadow-xs transition-colors hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="mb-1 flex items-center gap-1 text-xs text-slate-500">
                  <span className="truncate">{sellerName}</span>
                  {sellerVerified && (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  )}
                </div>
                <Link
                  href={`/products/${product.slug}`}
                  className="mb-1.5 line-clamp-2 text-[15px] font-semibold text-slate-950 hover:text-blue-700"
                >
                  {product.name}
                </Link>
                <RatingStars
                  rating={product.rating}
                  reviewCount={product.reviewCount}
                  className="mb-3"
                />
                <div className="mt-auto space-y-3 border-t border-slate-100 pt-3">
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
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-10 w-full whitespace-nowrap px-2 text-xs"
                      onClick={() => {
                        if (!user) {
                          showToast("Please sign in or register to add items to cart.", "info");
                          router.push("/login?next=/wishlist");
                          return;
                        }
                        addToCart(product, 1);
                      }}
                    >
                      <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Add to Cart</span>
                    </Button>
                    <Button
                      size="sm"
                      className="h-10 w-full whitespace-nowrap px-2 text-xs"
                      onClick={async () => {
                        const checkoutUrl = `/checkout?mode=buy&product=${encodeURIComponent(product.slug)}&qty=1`;
                        const activeUser = await ensureSession();
                        if (!activeUser) {
                          showToast("Please sign in or register to buy this product.", "info");
                          router.push(`/login?next=${encodeURIComponent(checkoutUrl)}`);
                          return;
                        }
                        router.push(checkoutUrl);
                      }}
                    >
                      <Zap className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Buy Now</span>
                    </Button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
