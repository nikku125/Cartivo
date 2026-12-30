"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronRight,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  Zap,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { RatingStars } from "@/components/product/RatingStars";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { cn, formatCurrency, getDiscountPercent } from "@/lib/utils";
import type { Product, ProductReview, Vendor } from "@/types";

interface ProductDetailClientProps {
  product: Product;
  vendor: Vendor;
  relatedProducts: Product[];
}

export function ProductDetailClient({
  product,
  vendor,
  relatedProducts,
}: ProductDetailClientProps) {
  const router = useRouter();
  const { user, ensureSession } = useAuth();
  const { addToCart, toggleWishlist, isWishlisted } = useCart();
  const { showToast } = useToast();
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<"description" | "specs" | "reviews">(
    "description"
  );
  const [reviews, setReviews] = useState<ProductReview[]>(product.reviews);
  const [reviewAuthor, setReviewAuthor] = useState("");
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewRating, setReviewRating] = useState(5);

  const handleSubmitReview = (e: FormEvent) => {
    e.preventDefault();
    if (!reviewAuthor.trim() || !reviewComment.trim()) return;
    const newReview: ProductReview = {
      id: `rev-${Date.now()}`,
      author: reviewAuthor.trim(),
      rating: reviewRating,
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      title: reviewTitle.trim() || "Great product",
      comment: reviewComment.trim(),
      verifiedPurchase: true,
    };
    setReviews((prev) => [newReview, ...prev]);
    setReviewAuthor("");
    setReviewTitle("");
    setReviewComment("");
    setReviewRating(5);
    showToast("Thank you! Your review has been added.");
  };
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        (product.variants ?? []).map((v) => [v.label, v.options[0]])
      )
  );

  const saved = isWishlisted(product.id);
  const discount = getDiscountPercent(product.price, product.compareAtPrice);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:text-slate-950">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href="/products" className="hover:text-slate-950">Products</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href={`/products?category=${product.categorySlug}`} className="hover:text-slate-950">
          {product.category}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-medium text-slate-900 truncate max-w-[200px] sm:max-w-none">
          {product.name}
        </span>
      </nav>

      {/* Top Split Section */}
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Image Gallery */}
        <div className="space-y-4 lg:col-span-6">
          <div className="relative aspect-square overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
            <img
              src={product.images[activeImage]}
              alt={product.name}
              className="h-full w-full object-contain"
            />
            {discount > 0 && (
              <span className="absolute top-4 left-4 rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">
                Save {discount}%
              </span>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="flex flex-wrap gap-3">
              {product.images.map((img, idx) => (
                <button
                  key={img}
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  className={cn(
                    "relative h-20 w-20 overflow-hidden rounded-xl border-2 bg-white transition-all",
                    activeImage === idx
                      ? "border-slate-950"
                      : "border-slate-200 opacity-75 hover:opacity-100"
                  )}
                >
                  <img src={img} alt="" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="flex flex-col lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            {product.badge && <Badge variant="blue">{product.badge}</Badge>}
            <span className={cn("text-xs font-medium inline-flex items-center gap-1", product.stock > 0 ? "text-emerald-700" : "text-rose-600")}>
              <Check className="h-3.5 w-3.5" />
              {product.stock > 0
                ? `In stock (${product.stock} ready to ship)`
                : "Out of stock"}
            </span>
          </div>

          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            {product.name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-4">
            <RatingStars rating={product.rating} reviewCount={product.reviewCount} size="md" />
            <span className="text-xs text-slate-400">SKU: {product.sku}</span>
          </div>

          <div className="mt-5 flex items-baseline gap-3">
            <span className="text-3xl font-extrabold text-slate-950">
              {formatCurrency(product.price)}
            </span>
            {product.compareAtPrice && (
              <span className="text-lg text-slate-400 line-through">
                {formatCurrency(product.compareAtPrice)}
              </span>
            )}
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
            {product.shortDescription}
          </p>

          {/* Variants */}
          {product.variants && product.variants.length > 0 && (
            <div className="mt-6 space-y-5 border-t border-slate-100 pt-6">
              {product.variants.map((variant) => (
                <div key={variant.label} className="space-y-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-900">{variant.label}</span>
                    <span className="text-slate-500">
                      {selectedVariants[variant.label]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {variant.options.map((opt) => {
                      const active = selectedVariants[variant.label] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setSelectedVariants((prev) => ({
                              ...prev,
                              [variant.label]: opt,
                            }))
                          }
                          className={cn(
                            "rounded-xl border px-4 py-2 text-sm font-medium transition-all",
                            active
                              ? "border-slate-950 bg-slate-950 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                          )}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quantity + Add to Cart + Buy Now */}
          <div className="mt-7 space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-32 shrink-0 items-center justify-between rounded-xl border border-slate-200 bg-white px-1.5 sm:w-36 sm:px-2">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="text-sm font-bold text-slate-950">{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <Button
                variant="outline"
                size="lg"
                disabled={product.stock <= 0}
                className="min-w-0 flex-1 whitespace-nowrap"
                onClick={async () => {
                  const activeUser = user ?? (await ensureSession());
                  if (!activeUser) {
                    showToast("Please sign in or register to add items to cart.", "info");
                    router.push(
                      `/login?next=${encodeURIComponent(`/products/${product.slug}`)}`
                    );
                    return;
                  }
                  void addToCart(product, quantity, selectedVariants);
                }}
              >
                <ShoppingBag className="h-4.5 w-4.5 shrink-0" />
                <span>Add to Cart</span>
              </Button>

              <Button
                variant="outline"
                size="lg"
                aria-label={saved ? "Remove from wishlist" : "Add to wishlist"}
                onClick={() => toggleWishlist(product.id, product)}
                className={cn(
                  "w-12 shrink-0 px-0",
                  saved && "border-rose-200 bg-rose-50 text-rose-600"
                )}
              >
                <Heart className={cn("h-5 w-5", saved && "fill-rose-500")} />
              </Button>
            </div>

            <Button
              size="lg"
              disabled={product.stock <= 0}
              className="w-full whitespace-nowrap bg-slate-950 hover:bg-blue-700"
              onClick={async () => {
                const checkoutUrl = `/checkout?mode=buy&product=${encodeURIComponent(product.slug)}&qty=${quantity}`;
                const activeUser = await ensureSession();
                if (!activeUser) {
                  showToast("Please sign in or register to buy this product.", "info");
                  router.push(`/login?next=${encodeURIComponent(checkoutUrl)}`);
                  return;
                }
                router.push(checkoutUrl);
              }}
            >
              <Zap className="h-4.5 w-4.5 shrink-0" />
              <span>Buy Now — {formatCurrency(product.price * quantity)}</span>
            </Button>
          </div>

          {/* Vendor Card */}
          <div className="mt-7 rounded-2xl border border-slate-200 bg-[#f7f7f5] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                  style={{ backgroundColor: vendor.accentColor }}
                >
                  {vendor.initials}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-950">
                      {vendor.name}
                    </span>
                    {vendor.verified && (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {vendor.location} · Replies {vendor.responseTime} · ★ {vendor.rating}
                  </p>
                </div>
              </div>
              <Link
                href={`/products?vendor=${vendor.slug}`}
                className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
              >
                Visit Store
              </Link>
            </div>
          </div>

          {/* Delivery Guarantees */}
          <div className="mt-5 grid grid-cols-1 gap-3 text-xs text-slate-600 sm:grid-cols-2">
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-white px-3.5 py-3">
              <Truck className="h-4 w-4 text-slate-900 shrink-0" />
              <span>Free express shipping on orders over {formatCurrency(150)}</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-white px-3.5 py-3">
              <RotateCcw className="h-4 w-4 text-slate-900 shrink-0" />
              <span>30-day hassle-free vendor returns</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs: Description / Specs / Reviews */}
      <div className="mt-14 border-t border-slate-200 pt-10">
        <div className="flex gap-6 border-b border-slate-200">
          {[
            { id: "description", label: "Overview" },
            { id: "specs", label: "Specifications" },
            { id: "reviews", label: `Reviews (${reviews.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={cn(
                "border-b-2 pb-3 text-sm font-semibold transition-colors",
                activeTab === tab.id
                  ? "border-slate-950 text-slate-950"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="py-6">
          {activeTab === "description" && (
            <p className="max-w-3xl text-sm leading-7 text-slate-600 sm:text-base">
              {product.description}
            </p>
          )}

          {activeTab === "specs" && (
            <dl className="max-w-2xl divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {Object.entries(product.specs).map(([key, value]) => (
                <div
                  key={key}
                  className="grid grid-cols-1 gap-1 px-5 py-3.5 text-sm sm:grid-cols-3"
                >
                  <dt className="font-semibold text-slate-900">{key}</dt>
                  <dd className="text-slate-600 sm:col-span-2">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {activeTab === "reviews" && (
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                {reviews.map((review) => (
                  <div
                    key={review.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-sm font-bold text-slate-950">
                          {review.author}
                        </span>
                        {review.verifiedPurchase && (
                          <Badge variant="emerald">Verified Purchase</Badge>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">{review.date}</span>
                    </div>
                    <div className="mt-2 flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Star
                          key={i}
                          className={cn(
                            "h-3.5 w-3.5",
                            i <= review.rating
                              ? "fill-amber-400 text-amber-400"
                              : "fill-slate-200 text-slate-200"
                          )}
                        />
                      ))}
                    </div>
                    <h4 className="mt-2.5 text-sm font-semibold text-slate-900">
                      {review.title}
                    </h4>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">
                      {review.comment}
                    </p>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleSubmitReview}
                className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-[#f7f7f5] p-5 lg:col-span-5"
              >
                <h3 className="text-base font-bold text-slate-950">
                  Write a Review
                </h3>
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Your Rating
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Rate ${star} stars`}
                        onClick={() => setReviewRating(star)}
                        className="p-0.5"
                      >
                        <Star
                          className={cn(
                            "h-5 w-5 transition-colors",
                            star <= reviewRating
                              ? "fill-amber-400 text-amber-400"
                              : "fill-slate-200 text-slate-200"
                          )}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <Input
                  label="Your name"
                  required
                  placeholder="Alex Rivera"
                  value={reviewAuthor}
                  onChange={(e) => setReviewAuthor(e.target.value)}
                />
                <Input
                  label="Review headline"
                  placeholder="Worth every penny"
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="review-comment"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Comment
                  </label>
                  <textarea
                    id="review-comment"
                    required
                    rows={3}
                    placeholder="Share your experience with this product..."
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <Button type="submit" className="w-full">
                  Post Review
                </Button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Related Products */}
      <section className="mt-12 border-t border-slate-200 pt-12">
        <div className="mb-6 flex items-end justify-between">
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            You May Also Like
          </h2>
          <Link href="/products" className="text-sm font-semibold text-blue-700 hover:underline">
            View all
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {relatedProducts.map((item) => (
            <ProductCard key={item.id} product={item} />
          ))}
        </div>
      </section>
    </div>
  );
}
