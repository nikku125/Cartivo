"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency } from "@/lib/utils";
import type { CartItem, Order } from "@/types";

export function CartClient() {
  const router = useRouter();
  const {
    items,
    subtotal,
    addresses,
    updateQuantity,
    removeFromCart,
    clearCart,
    placeOrder,
  } = useCart();
  const { user } = useAuth();
  const { showToast } = useToast();
  const searchParams = useSearchParams();

  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (searchParams.get("checkout") === "1" && items.length > 0) {
      setCheckoutOpen(true);
    }
  }, [searchParams, items.length]);

  const defaultAddr = addresses.find((a) => a.isDefault) ?? addresses[0];
  const [shippingName, setShippingName] = useState(
    user?.name ?? defaultAddr?.fullName ?? "Alex Rivera"
  );
  const [shippingEmail, setShippingEmail] = useState(
    user?.email ?? "alex.rivera@example.com"
  );
  const [shippingLine, setShippingLine] = useState(
    defaultAddr
      ? `${defaultAddr.street}, ${defaultAddr.city}, ${defaultAddr.state} ${defaultAddr.postalCode}`
      : "742 Evergreen Terrace, Austin, TX 78701"
  );

  // Group cart items by vendor (multi-vendor marketplace UX)
  const groupedByVendor = useMemo(() => {
    const map = new Map<string, CartItem[]>();
    for (const item of items) {
      const existing = map.get(item.product.vendorId) ?? [];
      existing.push(item);
      map.set(item.product.vendorId, existing);
    }
    return Array.from(map.entries()).map(([vendorId, vendorItems]) => {
      const firstVendor = vendorItems[0]?.product.vendor;
      const name = firstVendor?.name ?? "Cartivo Seller";
      return {
        vendor: {
          id: vendorId,
          name,
          initials:
            firstVendor?.initials ??
            name
              .split(" ")
              .map((p) => p[0])
              .join("")
              .slice(0, 2)
              .toUpperCase(),
          accentColor: firstVendor?.accentColor ?? "#0F172A",
          verified: firstVendor?.verified ?? false,
        },
        items: vendorItems,
        vendorTotal: vendorItems.reduce(
          (sum, item) => sum + item.product.price * item.quantity,
          0
        ),
      };
    });
  }, [items]);

  const discount = appliedPromo === "CARTIVO10" ? subtotal * 0.1 : 0;
  const shipping = subtotal >= 150 || subtotal === 0 ? 0 : 12;
  const estimatedTax = Math.max(0, subtotal - discount) * 0.08;
  const total = Math.max(0, subtotal - discount) + shipping + estimatedTax;

  const handleApplyPromo = (e: FormEvent) => {
    e.preventDefault();
    const code = promoCode.trim().toUpperCase();
    if (code === "CARTIVO10") {
      setAppliedPromo(code);
      setPromoError("");
      showToast("Promo code CARTIVO10 applied (10% off)");
    } else {
      setPromoError("Invalid code. Try CARTIVO10 for 10% off.");
    }
  };

  const handleConfirmOrder = async (e: FormEvent) => {
    e.preventDefault();
    const res = await placeOrder({
      items: items.map((i) => ({
        productId: i.product.id,
        quantity: i.quantity,
        selectedVariants: i.selectedVariants,
      })),
      shippingName: shippingName.trim(),
      shippingEmail: shippingEmail.trim(),
      shippingPhone: "0000000000",
      shippingAddress: { street: shippingLine.trim() },
      promoCode: appliedPromo ?? undefined,
      paymentMethod: "cod",
      clearCart: true,
    });
    if (res.error) {
      showToast(res.error, "info");
      return;
    }
    setCheckoutOpen(false);
    if (res.order) setPlacedOrder(res.order);
  };

  if (placedOrder) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6 lg:px-8">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <h1 className="text-3xl font-extrabold text-slate-950">
          Order Confirmed!
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Your demo order{" "}
          <span className="font-mono font-bold text-slate-950">
            {placedOrder.id}
          </span>{" "}
          for <strong>{formatCurrency(placedOrder.total)}</strong> has been added
          to your Customer Dashboard.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/dashboard/customer?tab=orders"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
          >
            View Order in Dashboard
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/products"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6 lg:px-8">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f4f4f2] text-slate-400">
          <ShoppingBag className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">
          Your cart is empty
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Explore curated products from independent Cartivo sellers and add your
          favorites to begin checkout.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Continue Shopping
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
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
            Multi-Vendor Checkout
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-950">
            Shopping Cart
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {items.reduce((sum, i) => sum + i.quantity, 0)} items from{" "}
            {groupedByVendor.length} verified{" "}
            {groupedByVendor.length === 1 ? "seller" : "sellers"}.
          </p>
        </div>
        <button
          type="button"
          onClick={clearCart}
          className="text-xs font-semibold text-slate-500 transition-colors hover:text-rose-600"
        >
          Clear cart
        </button>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Vendor-grouped items */}
        <div className="space-y-5 lg:col-span-8">
          {/* Free shipping progress */}
          <div className="rounded-2xl border border-slate-200 bg-[#f7f7f5] p-4">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
              <Truck className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
              {subtotal >= 150 ? (
                <span>You have unlocked <strong>free express shipping</strong> across all sellers!</span>
              ) : (
                <span>
                  Add <strong>{formatCurrency(150 - subtotal)}</strong> more to unlock free express shipping.
                </span>
              )}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${Math.min(100, (subtotal / 150) * 100)}%` }}
              />
            </div>
          </div>

          {groupedByVendor.map(({ vendor, items: vendorItems, vendorTotal }) => (
            <section
              key={vendor.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-bold text-white"
                    style={{ backgroundColor: vendor.accentColor }}
                  >
                    {vendor.initials}
                  </div>
                  <span className="text-sm font-bold text-slate-950">{vendor.name}</span>
                  {vendor.verified && (
                    <ShieldCheck className="h-4 w-4 text-blue-600" />
                  )}
                </div>
                <span className="text-xs font-semibold text-slate-500">
                  Vendor subtotal: {formatCurrency(vendorTotal)}
                </span>
              </div>

              <ul className="divide-y divide-slate-100">
                {vendorItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center"
                  >
                    <Link
                      href={`/products/${item.product.slug}`}
                      className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#f4f4f2]"
                    >
                      <img
                        src={item.product.images[0]}
                        alt={item.product.name}
                        className="h-full w-full object-cover"
                      />
                    </Link>

                    <div className="min-w-0 flex-1 space-y-1">
                      <Link
                        href={`/products/${item.product.slug}`}
                        className="text-sm font-bold text-slate-950 hover:text-blue-700 sm:text-base"
                      >
                        {item.product.name}
                      </Link>
                      {Object.keys(item.selectedVariants).length > 0 && (
                        <p className="text-xs text-slate-500">
                          {Object.entries(item.selectedVariants)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" · ")}
                        </p>
                      )}
                      <p className="text-xs font-medium text-emerald-700">In Stock</p>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                      <span className="text-base font-bold text-slate-950">
                        {formatCurrency(item.product.price * item.quantity)}
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-white px-1">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold text-slate-950">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${item.product.name}`}
                          onClick={() => removeFromCart(item.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Right: Order Summary */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <h2 className="text-lg font-bold text-slate-950">Order Summary</h2>

            <form onSubmit={handleApplyPromo} className="space-y-2">
              <label
                htmlFor="promo-code"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"
              >
                <Tag className="h-3.5 w-3.5" />
                Promo Code
              </label>
              <div className="flex gap-2">
                <input
                  id="promo-code"
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Enter CARTIVO10"
                  className="h-10 flex-1 rounded-xl border border-slate-200 px-3 text-sm uppercase placeholder:normal-case focus:border-slate-900 focus:outline-none"
                />
                <Button type="submit" variant="secondary" className="h-10 px-4">
                  Apply
                </Button>
              </div>
              {promoError && (
                <p className="text-xs font-medium text-rose-600">{promoError}</p>
              )}
              {appliedPromo && (
                <p className="text-xs font-medium text-emerald-700">
                  Code {appliedPromo} applied — saving {formatCurrency(discount)}.
                </p>
              )}
            </form>

            <dl className="space-y-3 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="font-semibold text-slate-950">
                  {formatCurrency(subtotal)}
                </dd>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Discount (10%)</dt>
                  <dd className="font-semibold">-{formatCurrency(discount)}</dd>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <dt>Shipping</dt>
                <dd className="font-semibold text-slate-950">
                  {shipping === 0 ? "Free" : formatCurrency(shipping)}
                </dd>
              </div>
              <div className="flex justify-between text-slate-600">
                <dt>Estimated Tax</dt>
                <dd className="font-semibold text-slate-950">
                  {formatCurrency(estimatedTax)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-extrabold text-slate-950">
                <dt>Total</dt>
                <dd>{formatCurrency(total)}</dd>
              </div>
            </dl>

            <Button
              size="lg"
              className="w-full"
              onClick={() => router.push("/checkout")}
            >
              <Lock className="h-4 w-4" />
              Proceed to Checkout
            </Button>

            <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Protected by Cartivo Buyer Guarantee
            </div>
          </div>
        </aside>
      </div>

      {/* Demo Checkout Confirmation Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setCheckoutOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-950">
                  Demo Checkout
                </h2>
                <p className="text-xs text-slate-500">
                  Frontend preview — no real payment is charged.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close checkout modal"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmOrder} className="space-y-4">
              <Input
                label="Recipient name"
                required
                value={shippingName}
                onChange={(e) => setShippingName(e.target.value)}
              />
              <Input
                label="Email address"
                type="email"
                required
                value={shippingEmail}
                onChange={(e) => setShippingEmail(e.target.value)}
              />
              <Input
                label="Shipping address"
                required
                value={shippingLine}
                onChange={(e) => setShippingLine(e.target.value)}
              />

              <div className="flex items-center justify-between rounded-xl bg-[#f7f7f5] px-4 py-3 text-sm">
                <span className="font-medium text-slate-600">Order Total</span>
                <span className="text-base font-extrabold text-slate-950">
                  {formatCurrency(total)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCheckoutOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit">Place Demo Order</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
