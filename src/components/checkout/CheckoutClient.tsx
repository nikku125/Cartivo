"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  Info,
  MapPin,
  Pencil,
  Percent,
  Plus,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  Truck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { AddressMapPickerModal } from "@/components/address/AddressMapPickerModal";
import { launchRazorpayUpiCheckout } from "@/components/orders/RetryPaymentButton";
import { cn, formatCurrency, getDiscountPercent } from "@/lib/utils";
import type { Address, Order, Product } from "@/types";

type CheckoutStep = 1 | 2 | 3;
type PaymentMethod = "card" | "upi" | "cod";

interface CheckoutLine {
  key: string;
  product: Product;
  quantity: number;
  selectedVariants: Record<string, string>;
}

function getEstimatedDeliveryLabel() {
  const date = new Date();
  date.setDate(date.getDate() + 3);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    weekday: "short",
  });
}

export function CheckoutClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const {
    items: cartItems,
    addresses,
    addAddress,
    updateAddress,
    removeAddress,
    setDefaultAddress,
    placeOrder,
  } = useCart();
  const { showToast } = useToast();

  const buyMode = searchParams.get("mode") === "buy";
  const buySlug = searchParams.get("product");
  const buyQtyParam = Number(searchParams.get("qty") ?? "1");

  // Single-item Buy Now fetched live from Supabase catalog API
  const [buyProduct, setBuyProduct] = useState<Product | null>(null);
  const [loadingBuyProduct, setLoadingBuyProduct] = useState(
    Boolean(buyMode && buySlug)
  );
  const [placingOrder, setPlacingOrder] = useState(false);

  useEffect(() => {
    if (!buyMode || !buySlug) {
      setBuyProduct(null);
      setLoadingBuyProduct(false);
      return;
    }
    let active = true;
    setLoadingBuyProduct(true);
    fetch(`/api/catalog`)
      .then((r) => r.json())
      .then((data: { products?: Product[] }) => {
        if (!active) return;
        const found = (data.products ?? []).find((p) => p.slug === buySlug) ?? null;
        setBuyProduct(found);
      })
      .catch(() => {
        if (active) setBuyProduct(null);
      })
      .finally(() => {
        if (active) setLoadingBuyProduct(false);
      });
    return () => {
      active = false;
    };
  }, [buyMode, buySlug]);

  const [buyQuantity, setBuyQuantity] = useState(
    Number.isFinite(buyQtyParam) && buyQtyParam >= 1 ? Math.floor(buyQtyParam) : 1
  );
  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>({});

  useEffect(() => {
    if (Number.isFinite(buyQtyParam) && buyQtyParam >= 1) {
      setBuyQuantity(Math.floor(buyQtyParam));
    }
  }, [buyQtyParam]);

  const checkoutLines: CheckoutLine[] = useMemo(() => {
    if (buyProduct) {
      const defaults = Object.fromEntries(
        (buyProduct.variants ?? []).map((v) => [v.label, v.options[0]])
      );
      return [
        {
          key: buyProduct.id,
          product: buyProduct,
          quantity: Math.min(Math.max(1, buyQuantity), buyProduct.stock),
          selectedVariants: defaults,
        },
      ];
    }

    return cartItems.map((item) => ({
      key: item.id,
      product: item.product,
      quantity: Math.min(
        Math.max(1, cartQuantities[item.id] ?? item.quantity),
        item.product.stock
      ),
      selectedVariants: item.selectedVariants,
    }));
  }, [buyProduct, buyQuantity, cartItems, cartQuantities]);

  const [step, setStep] = useState<CheckoutStep>(2); // Land straight on Order Summary (like screenshot!)
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? ""
  );
  const [addAddressOpen, setAddAddressOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);

  // Email for delivery
  const [deliveryEmail, setDeliveryEmail] = useState(user?.email ?? "");
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState(user?.email ?? "");

  // Price Details accordions
  const [feesOpen, setFeesOpen] = useState(false);
  const [discountsOpen, setDiscountsOpen] = useState(false);

  // Payment step state (UPI via Razorpay + Cash on Delivery)
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "upi">("upi");
  const [rzpStatus, setRzpStatus] = useState<{
    configured: boolean;
    keysPresent: boolean;
    serviceKeyPresent: boolean;
    mode: "test" | "live" | "unconfigured";
    usdToInrRate: number;
  }>({
    configured: false,
    keysPresent: false,
    serviceKeyPresent: false,
    mode: "unconfigured",
    usdToInrRate: 84,
  });
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>("");

  useEffect(() => {
    fetch("/api/payments/config")
      .then((r) => r.json())
      .then((data: { razorpay?: typeof rzpStatus }) => {
        if (data.razorpay) setRzpStatus(data.razorpay);
      })
      .catch(() => {
        // Leave defaults (COD still works seamlessly)
      });
  }, []);

  useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `ctv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }, []);

  useEffect(() => {
    if (user?.email && !deliveryEmail) {
      setDeliveryEmail(user.email);
      setEmailDraft(user.email);
    }
  }, [user, deliveryEmail]);

  const activeAddress: Address | undefined =
    addresses.find((a) => a.id === selectedAddressId) ??
    addresses.find((a) => a.isDefault) ??
    addresses[0];

  // Price breakdown calculations
  const mrpTotal = useMemo(
    () =>
      checkoutLines.reduce(
        (sum, line) =>
          sum + (line.product.compareAtPrice ?? line.product.price) * line.quantity,
        0
      ),
    [checkoutLines]
  );

  const sellingSubtotal = useMemo(
    () =>
      checkoutLines.reduce(
        (sum, line) => sum + line.product.price * line.quantity,
        0
      ),
    [checkoutLines]
  );

  const shippingFee = sellingSubtotal >= 150 || sellingSubtotal === 0 ? 0 : 9;
  const platformFee = checkoutLines.length > 0 ? 1 : 0;
  const totalFees = shippingFee + platformFee;
  const productDiscount = Math.max(0, mrpTotal - sellingSubtotal);
  const totalAmount = sellingSubtotal + totalFees;
  const deliveryDateLabel = useMemo(() => getEstimatedDeliveryLabel(), []);

  const handleMapAddressSaved = (addr: Omit<Address, "id">) => {
    if (editingAddress) {
      updateAddress(editingAddress.id, addr);
      setSelectedAddressId(editingAddress.id);
    } else {
      addAddress(addr);
      setSelectedAddressId("");
    }
    setEditingAddress(null);
    setStep(2);
  };

  const handleSaveEmail = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = emailDraft.trim();
    if (!cleaned || !cleaned.includes("@")) {
      showToast("Please enter a valid email address", "info");
      return;
    }
    setDeliveryEmail(cleaned);
    setEditingEmail(false);
    showToast("Delivery email saved");
  };

  const handlePlaceOrder = async () => {
    // Hard guard against double-clicks / duplicate submissions
    if (submittingRef.current || placingOrder) return;

    if (!user) {
      showToast("Please sign in to place your order.", "info");
      router.push(
        `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
      );
      return;
    }
    if (!deliveryEmail) {
      setStep(2);
      setEditingEmail(true);
      showToast("Please add an email ID for delivery updates", "info");
      return;
    }
    if (!activeAddress || !activeAddress.fullName.trim() || !activeAddress.phone.trim()) {
      setStep(1);
      showToast("Customer name, phone number, and shipping address are required.", "info");
      return;
    }

    submittingRef.current = true;
    setPlacingOrder(true);
    try {
      const result = await placeOrder({
        items: checkoutLines.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
          selectedVariants: line.selectedVariants,
        })),
        shippingName: activeAddress.fullName.trim(),
        shippingEmail: deliveryEmail.trim(),
        shippingPhone: activeAddress.phone.trim(),
        shippingAddress: {
          label: activeAddress.label,
          street: activeAddress.street,
          city: activeAddress.city,
          state: activeAddress.state,
          postalCode: activeAddress.postalCode,
          country: activeAddress.country,
        },
        paymentMethod,
        idempotencyKey: idempotencyKeyRef.current,
        clearCart: !buyProduct,
      });

      if (result.error) {
        showToast(result.error, "info");
        submittingRef.current = false;
        setPlacingOrder(false);
        return;
      }

      if (result.order && paymentMethod === "upi") {
        if (!rzpStatus.configured) {
          showToast(
            `Order ${result.order.id} saved as pending payment. Add Razorpay test keys to complete UPI payment.`,
            "info"
          );
          router.replace(`/orders/${encodeURIComponent(result.order.id)}`);
          return;
        }

        if (!result.dbId) {
          router.replace(`/orders/${encodeURIComponent(result.order.id)}`);
          return;
        }

        await launchRazorpayUpiCheckout({
          orderId: result.dbId,
          onSuccess: () => {
            showToast("UPI payment verified and order confirmed!");
            router.replace(`/orders/${encodeURIComponent(result.order!.id)}`);
          },
          onError: (msg) => {
            showToast(msg, "info");
            router.replace(`/orders/${encodeURIComponent(result.order!.id)}`);
          },
          onDismiss: () => {
            showToast(
              "Payment cancelled. Your order stays pending until paid.",
              "info"
            );
            router.replace(`/orders/${encodeURIComponent(result.order!.id)}`);
          },
        });
        return;
      }

      if (result.order) {
        setPlacedOrder(result.order);
        router.replace(`/orders/${encodeURIComponent(result.order.id)}`);
      }
    } catch {
      submittingRef.current = false;
      setPlacingOrder(false);
      showToast("Network error while placing order. Please retry.", "info");
    }
  };

  if (placedOrder) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <h1 className="text-3xl font-extrabold text-slate-950">
          Order Placed Successfully!
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Order{" "}
          <span className="font-mono font-bold text-slate-950">
            {placedOrder.id}
          </span>{" "}
          for <strong>{formatCurrency(placedOrder.total)}</strong> will be
          delivered by <strong>{deliveryDateLabel}</strong>. Confirmation sent to{" "}
          <strong>{deliveryEmail}</strong>.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/dashboard/customer?tab=orders"
            className="inline-flex h-11 items-center rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Track Order
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    );
  }

  if (loadingBuyProduct) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (checkoutLines.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-950">
          Nothing to check out
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Pick a product and click <strong>Buy Now</strong> or add items to your
          cart first.
        </p>
        <Link
          href="/products"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Browse Products
        </Link>
      </div>
    );
  }

  const steps: { id: CheckoutStep; label: string }[] = [
    { id: 1, label: "Address" },
    { id: 2, label: "Order Summary" },
    { id: 3, label: "Payment" },
  ];

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f4f5f7] pb-16">
      {/* Top 3-Step Progress Stepper */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-center px-4 py-4 sm:px-6">
          <ol className="flex w-full max-w-md items-center justify-between">
            {steps.map((s, idx) => {
              const completed = step > s.id;
              const current = step === s.id;
              return (
                <li key={s.id} className="flex flex-1 items-center last:flex-none">
                  <button
                    type="button"
                    onClick={() => {
                      if (s.id <= step || s.id === 2) setStep(s.id);
                    }}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors",
                        completed
                          ? "border-blue-700 bg-white text-blue-700"
                          : current
                          ? "border-blue-700 bg-blue-700 text-white"
                          : "border-slate-300 bg-white text-slate-400"
                      )}
                    >
                      {completed ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : s.id}
                    </span>
                    <span
                      className={cn(
                        "text-xs whitespace-nowrap",
                        current
                          ? "font-bold text-slate-950"
                          : completed
                          ? "font-medium text-slate-600"
                          : "text-slate-400"
                      )}
                    >
                      {s.label}
                    </span>
                  </button>
                  {idx < steps.length - 1 && (
                    <div
                      className={cn(
                        "mx-2 -mt-5 h-0.5 flex-1 rounded-full transition-colors",
                        step > s.id ? "bg-blue-700" : "bg-slate-200"
                      )}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="mx-auto grid max-w-6xl gap-5 px-4 pt-5 sm:px-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN */}
        <div className="space-y-4 lg:col-span-8">
          {/* STEP 1: ADDRESS SELECTION */}
          {step === 1 && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <h1 className="flex items-center gap-2 text-base font-bold text-slate-950">
                  <MapPin className="h-4.5 w-4.5 text-blue-700" />
                  Select Delivery Address
                </h1>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingAddress(null);
                    setAddAddressOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add New Address
                </Button>
              </div>
              <div className="divide-y divide-slate-100">
                {addresses.map((addr) => {
                  const selected = addr.id === activeAddress?.id;
                  return (
                    <div
                      key={addr.id}
                      className={cn(
                        "flex items-start gap-3.5 px-5 py-4 transition-colors hover:bg-slate-50",
                        selected && "bg-blue-50/40"
                      )}
                    >
                      <label className="flex flex-1 cursor-pointer items-start gap-3.5 min-w-0">
                        <input
                          type="radio"
                          name="delivery-address"
                          checked={selected}
                          onChange={() => {
                            setSelectedAddressId(addr.id);
                            setDefaultAddress(addr.id);
                          }}
                          className="mt-1 h-4 w-4 accent-blue-700"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-950">
                              {addr.fullName}
                            </span>
                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-700 uppercase">
                              {addr.label}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-slate-600">
                            {addr.street}, {addr.city}, {addr.state}{" "}
                            {addr.postalCode}
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-slate-500">
                            {addr.phone}
                          </p>
                        </div>
                      </label>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${addr.label} address`}
                          onClick={() => {
                            setEditingAddress(addr);
                            setAddAddressOpen(true);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${addr.label} address`}
                          onClick={() => {
                            removeAddress(addr.id);
                            if (selectedAddressId === addr.id) {
                              setSelectedAddressId("");
                            }
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
                <Button onClick={() => setStep(2)}>Deliver Here</Button>
              </div>
            </section>
          )}

          {/* STEP 2: ORDER SUMMARY (Matches Reference Screenshot!) */}
          {step === 2 && (
            <>
              {/* Deliver to Card */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-slate-700">
                      Deliver to:
                    </p>
                    {activeAddress ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-bold text-slate-950">
                            {activeAddress.fullName}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-600 uppercase">
                            {activeAddress.label}
                          </span>
                        </div>
                        <p className="max-w-xl text-sm leading-relaxed text-slate-600">
                          {activeAddress.street}, {activeAddress.city},{" "}
                          {activeAddress.state} {activeAddress.postalCode}
                        </p>
                        <p className="text-sm font-medium text-slate-700">
                          {activeAddress.phone}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-slate-500">
                        No delivery address saved yet.
                      </p>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setStep(1)}
                    className="shrink-0 text-blue-700 border-slate-200 hover:bg-blue-50"
                  >
                    {activeAddress ? "Change" : "Add"}
                  </Button>
                </div>
              </section>

              {/* Product Details Cards */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="divide-y divide-slate-100">
                  {checkoutLines.map((line) => {
                    const sellerName = line.product.vendor?.name ?? "Cartivo Seller";
                    const sellerVerified = line.product.vendor?.verified ?? false;
                    const discountPct = getDiscountPercent(
                      line.product.price,
                      line.product.compareAtPrice
                    );
                    const maxQty = Math.min(10, Math.max(1, line.product.stock));
                    return (
                      <div key={line.key} className="p-5 space-y-4">
                        {/* Deal / Vendor badge */}
                        <div className="flex flex-wrap items-center gap-2">
                          {line.product.badge && (
                            <Badge variant="emerald">
                              {line.product.badge.toUpperCase()}
                            </Badge>
                          )}
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                            Sold by {sellerName}
                            {sellerVerified && (
                              <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                            )}
                          </span>
                        </div>

                        {/* Image + Details */}
                        <div className="flex flex-col gap-4 sm:flex-row">
                          <div className="flex flex-col items-center gap-2.5 shrink-0">
                            <Link
                              href={`/products/${line.product.slug}`}
                              className="h-24 w-24 overflow-hidden rounded-xl border border-slate-100 bg-[#f4f4f2]"
                            >
                              <img
                                src={line.product.images[0]}
                                alt={line.product.name}
                                className="h-full w-full object-cover"
                              />
                            </Link>
                            <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800">
                              <span>Qty:</span>
                              <select
                                aria-label={`Quantity for ${line.product.name}`}
                                value={line.quantity}
                                onChange={(e) => {
                                  const nextQty = Number(e.target.value);
                                  if (buyProduct) {
                                    setBuyQuantity(nextQty);
                                  } else {
                                    setCartQuantities((prev) => ({
                                      ...prev,
                                      [line.key]: nextQty,
                                    }));
                                  }
                                }}
                                className="bg-transparent font-bold focus:outline-none"
                              >
                                {Array.from({ length: maxQty }, (_, i) => i + 1).map(
                                  (n) => (
                                    <option key={n} value={n}>
                                      {n}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <Link
                              href={`/products/${line.product.slug}`}
                              className="text-base font-bold text-slate-950 hover:text-blue-700"
                            >
                              {line.product.name}
                            </Link>
                            <p className="text-xs leading-relaxed text-slate-500">
                              {line.product.shortDescription}
                            </p>

                            {/* Rating */}
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <span className="inline-flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((i) => (
                                  <Star
                                    key={i}
                                    className={cn(
                                      "h-3.5 w-3.5",
                                      i <= Math.round(line.product.rating)
                                        ? "fill-emerald-600 text-emerald-600"
                                        : "fill-slate-200 text-slate-200"
                                    )}
                                  />
                                ))}
                              </span>
                              <span className="text-xs font-semibold text-emerald-700">
                                {line.product.rating.toFixed(1)}
                              </span>
                              <span className="text-xs text-slate-400">
                                ({line.product.reviewCount.toLocaleString()})
                              </span>
                            </div>

                            {/* Price & discount */}
                            <div className="flex flex-wrap items-baseline gap-2 pt-1.5">
                              {discountPct > 0 && (
                                <span className="text-sm font-bold text-emerald-600">
                                  ↓{discountPct}%
                                </span>
                              )}
                              {line.product.compareAtPrice && (
                                <span className="text-sm text-slate-400 line-through">
                                  {formatCurrency(
                                    line.product.compareAtPrice * line.quantity
                                  )}
                                </span>
                              )}
                              <span className="text-xl font-extrabold text-slate-950">
                                {formatCurrency(line.product.price * line.quantity)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Estimated delivery row */}
                        <div className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700">
                          <Truck className="h-4 w-4 text-emerald-600" />
                          <span>
                            Delivery by{" "}
                            <strong className="text-slate-950">
                              {deliveryDateLabel}
                            </strong>
                            {shippingFee === 0 && (
                              <span className="ml-1.5 font-semibold text-emerald-700">
                                · Free Shipping
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Email ID row (matches screenshot!) */}
                <div className="border-t border-slate-100 px-5 py-4">
                  {editingEmail ? (
                    <form
                      onSubmit={handleSaveEmail}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <input
                        type="email"
                        required
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        placeholder="you@gmail.com"
                        className="h-10 flex-1 rounded-xl border border-slate-200 px-3.5 text-sm focus:border-blue-700 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <Button type="submit" size="sm">
                          Save Email
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingEmail(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 text-sm text-slate-700">
                        <FileText className="h-4 w-4 text-slate-400" />
                        <span>
                          {deliveryEmail ? (
                            <>
                              Order confirmation will be sent to{" "}
                              <strong className="text-slate-950">
                                {deliveryEmail}
                              </strong>
                            </>
                          ) : (
                            "Email ID required for delivery"
                          )}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEmailDraft(deliveryEmail);
                          setEditingEmail(true);
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        {deliveryEmail ? "Change" : "Add Email"}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              <p className="px-1 text-[11px] text-slate-500">
                By continuing with the order, you confirm that you agree to
                Cartivo&apos;s{" "}
                <span className="font-medium text-blue-700">Terms of Use</span>{" "}
                and{" "}
                <span className="font-medium text-blue-700">Privacy Policy</span>.
              </p>
            </>
          )}

          {/* STEP 3: PAYMENT (UPI via Razorpay + Cash on Delivery) */}
          {step === 3 && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-bold text-slate-950">
                  Choose Payment Method
                </h2>
                <p className="text-xs text-slate-500">
                  Cartivo collects payments centrally. Prices, stock, and payment signatures are verified strictly on the server.
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                <label
                  className={cn(
                    "flex cursor-pointer items-start gap-3.5 px-5 py-4 transition-colors",
                    paymentMethod === "upi" ? "bg-blue-50/50" : "hover:bg-slate-50"
                  )}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === "upi"}
                    onChange={() => setPaymentMethod("upi")}
                    className="mt-1 h-4 w-4 accent-blue-700"
                  />
                  <Smartphone className="mt-0.5 h-5 w-5 text-blue-700" />
                  <div className="flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-950">
                        UPI via Razorpay
                      </p>
                      {rzpStatus.configured ? (
                        <Badge variant={rzpStatus.mode === "test" ? "blue" : "emerald"}>
                          {rzpStatus.mode === "test" ? "Test Mode Ready" : "Live"}
                        </Badge>
                      ) : (
                        <Badge variant="amber">Test Keys Needed</Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      Pay securely via any UPI app (Google Pay, PhonePe, Paytm, BHIM, or QR). Approx.{" "}
                      <strong className="text-slate-900">
                        ₹{Math.round(totalAmount * rzpStatus.usdToInrRate).toLocaleString("en-IN")}
                      </strong>{" "}
                      (converted at ₹{rzpStatus.usdToInrRate}/$1).
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Order stays <strong>pending</strong> until Razorpay signature &amp; webhook are verified on the server.
                    </p>
                    {!rzpStatus.configured && paymentMethod === "upi" && (
                      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                        Razorpay test mode is not configured in <code>.env.local</code> yet (missing{" "}
                        {[
                          !rzpStatus.keysPresent && "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET",
                          !rzpStatus.serviceKeyPresent && "SUPABASE_SERVICE_ROLE_KEY",
                        ]
                          .filter(Boolean)
                          .join(" and ")}
                        ). You can still save the order as pending payment or choose <strong>Cash on Delivery (COD)</strong>.
                      </div>
                    )}
                  </div>
                </label>

                <label
                  className={cn(
                    "flex cursor-pointer items-start gap-3.5 px-5 py-4 transition-colors",
                    paymentMethod === "cod" ? "bg-emerald-50/40" : "hover:bg-slate-50"
                  )}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === "cod"}
                    onChange={() => setPaymentMethod("cod")}
                    className="mt-1 h-4 w-4 accent-emerald-600"
                  />
                  <Banknote className="mt-0.5 h-5 w-5 text-emerald-700" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-950">
                        Cash on Delivery (COD)
                      </p>
                      <Badge variant="emerald">Available</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Pay {formatCurrency(totalAmount)} in cash or UPI when your order arrives at your doorstep.
                    </p>
                  </div>
                </label>

                <div className="flex items-start gap-3.5 px-5 py-4 opacity-55">
                  <input
                    type="radio"
                    name="payment"
                    disabled
                    className="mt-1 h-4 w-4"
                  />
                  <CreditCard className="mt-0.5 h-5 w-5 text-slate-500" />
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-700">
                        Credit / Debit Card
                      </p>
                      <Badge variant="neutral">Coming soon</Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      Online card payments will be enabled in a future update.
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-950"
                >
                  ← Back to Order Summary
                </button>
                <Button
                  onClick={handlePlaceOrder}
                  disabled={placingOrder}
                  className={cn(
                    paymentMethod === "upi"
                      ? "bg-blue-700 hover:bg-blue-800"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  )}
                >
                  {placingOrder
                    ? paymentMethod === "upi"
                      ? "Creating UPI Order..."
                      : "Placing COD Order..."
                    : paymentMethod === "upi"
                    ? rzpStatus.configured
                      ? `Pay with UPI — ${formatCurrency(totalAmount)}`
                      : `Place Pending UPI Order — ${formatCurrency(totalAmount)}`
                    : `Confirm COD Order — ${formatCurrency(totalAmount)}`}
                </Button>
              </div>
            </section>
          )}
        </div>

        {/* RIGHT STICKY COLUMN: PRICE DETAILS (Matches Reference Screenshot!) */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-950">
              Price Details
            </h2>

            <div className="space-y-3 text-sm">
              {/* Selling / MRP Price */}
              <div className="flex items-center justify-between text-slate-700">
                <span className="border-b border-dotted border-slate-400">
                  Selling Price
                </span>
                <span className="font-medium text-slate-950">
                  {formatCurrency(mrpTotal)}
                </span>
              </div>

              {/* Fees expandable */}
              <div>
                <button
                  type="button"
                  onClick={() => setFeesOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between text-slate-700"
                >
                  <span className="inline-flex items-center gap-1">
                    Fees
                    {feesOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="font-medium text-slate-950">
                    {formatCurrency(totalFees)}
                  </span>
                </button>
                {feesOpen && (
                  <div className="mt-2 space-y-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Shipping Fee</span>
                      <span className={shippingFee === 0 ? "text-emerald-700 font-semibold" : ""}>
                        {shippingFee === 0 ? "Free" : formatCurrency(shippingFee)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Platform Fee</span>
                      <span>{formatCurrency(platformFee)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Discounts expandable */}
              <div>
                <button
                  type="button"
                  onClick={() => setDiscountsOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between text-slate-700"
                >
                  <span className="inline-flex items-center gap-1">
                    Discounts
                    {discountsOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="font-semibold text-emerald-600">
                    -{formatCurrency(productDiscount)}
                  </span>
                </button>
                {discountsOpen && (
                  <div className="mt-2 space-y-1.5 rounded-xl bg-emerald-50/60 px-3 py-2 text-xs text-emerald-800">
                    <div className="flex justify-between">
                      <span>Item Discount</span>
                      <span className="font-semibold">
                        -{formatCurrency(productDiscount)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Total Amount */}
              <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-3 text-base font-extrabold text-slate-950">
                <span>Total Amount</span>
                <span>{formatCurrency(totalAmount)}</span>
              </div>
            </div>

            {/* Savings Banner */}
            {productDiscount > 0 && (
              <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700">
                <Percent className="h-3.5 w-3.5 rounded-full bg-emerald-600 p-0.5 text-white" />
                You&apos;ll save {formatCurrency(productDiscount)} on this order!
              </div>
            )}
          </div>

          {/* Sticky Bottom Price + Continue Card (matches screenshot!) */}
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              {mrpTotal > totalAmount && (
                <p className="text-xs text-slate-400 line-through">
                  {formatCurrency(mrpTotal)}
                </p>
              )}
              <p className="inline-flex items-center gap-1.5 text-xl font-extrabold text-slate-950">
                {formatCurrency(totalAmount)}
                <Info className="h-3.5 w-3.5 text-slate-400" />
              </p>
            </div>

            {step === 2 ? (
              <Button
                size="lg"
                onClick={() => {
                  if (!activeAddress) {
                    setStep(1);
                    showToast("Please select or add a delivery address", "info");
                    return;
                  }
                  setStep(3);
                }}
                className="min-w-[140px] bg-blue-700 hover:bg-blue-800"
              >
                Continue
              </Button>
            ) : step === 1 ? (
              <Button
                size="lg"
                onClick={() => setStep(2)}
                className="min-w-[140px]"
              >
                Deliver Here
              </Button>
            ) : (
              <Button
                size="lg"
                disabled={placingOrder}
                onClick={handlePlaceOrder}
                className={cn(
                  "min-w-[140px]",
                  paymentMethod === "upi"
                    ? "bg-blue-700 hover:bg-blue-800"
                    : "bg-emerald-600 hover:bg-emerald-700"
                )}
              >
                {placingOrder
                  ? "Processing..."
                  : paymentMethod === "upi"
                  ? "Pay with UPI"
                  : "Place Order"}
              </Button>
            )}
          </div>
        </aside>
      </div>

      {/* Interactive Map Add / Edit Address Modal */}
      <AddressMapPickerModal
        open={addAddressOpen}
        editingAddress={editingAddress}
        defaultFullName={user?.name ?? activeAddress?.fullName ?? ""}
        defaultPhone={activeAddress?.phone ?? ""}
        onClose={() => {
          setAddAddressOpen(false);
          setEditingAddress(null);
        }}
        onSave={handleMapAddressSaved}
      />
    </div>
  );
}
