"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  Phone,
  Truck,
} from "lucide-react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/Badge";
import { CancelOrderButton } from "@/components/orders/CancelOrderButton";
import { RetryPaymentButton } from "@/components/orders/RetryPaymentButton";
import { formatCurrency } from "@/lib/utils";

interface OrderDetailRow {
  id: string;
  order_number: string;
  status: string;
  payment_method: string;
  payment_status: string;
  subtotal: number;
  discount_amount: number;
  shipping_amount: number;
  tax_amount: number;
  total_amount: number;
  shipping_name: string;
  shipping_email: string;
  shipping_phone: string | null;
  shipping_address: unknown;
  notes: string | null;
  created_at: string;
  order_items: Array<{
    id: string;
    product_id: string | null;
    product_name: string;
    product_image: string | null;
    quantity: number;
    unit_price: number;
    line_total: number;
    fulfillment_status: string;
  }>;
  payments: Array<{
    razorpay_payment_id: string | null;
    status: string;
  }>;
}

function OrderDetailLoader({
  userId,
  orderNumber,
}: {
  userId: string;
  orderNumber: string;
}) {
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderDetailRow | null>(null);

  const loadOrder = () => {
    const supabase = createClient();
    supabase
      .from("orders")
      .select(
        "*, order_items (id, product_id, product_name, product_image, quantity, unit_price, line_total, fulfillment_status), payments (razorpay_payment_id, status)"
      )
      .eq("order_number", orderNumber)
      .eq("customer_id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setOrder({
            ...data,
            order_items: Array.isArray(data.order_items) ? data.order_items : [],
            payments: Array.isArray(data.payments) ? data.payments : [],
          });
        } else {
          setOrder(null);
        }
        setLoading(false);
      });
  };

  useEffect(() => {
    loadOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, orderNumber]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#f4f5f7]">
        <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-950">Order not found</h1>
        <p className="mt-2 text-sm text-slate-500">
          This order does not exist under the account signed in on this tab.
        </p>
        <Link
          href="/orders"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white"
        >
          Back to My Orders
        </Link>
      </div>
    );
  }

  const addr =
    order.shipping_address &&
    typeof order.shipping_address === "object" &&
    !Array.isArray(order.shipping_address)
      ? (order.shipping_address as Record<string, string>)
      : {};
  const addrLine = [addr.street, addr.city, addr.state, addr.postalCode, addr.country]
    .filter(Boolean)
    .join(", ");

  const paymentRecord = order.payments[0] ?? null;
  const isCancelled = order.status === "cancelled";
  const isPaid =
    order.payment_status === "paid" || order.payment_status === "cod_collected";
  const needsUpiPayment =
    !isCancelled &&
    order.payment_method === "upi" &&
    (order.payment_status === "pending" || order.payment_status === "failed");
  const canCancel = order.status === "pending" || order.status === "processing";
  const placedDate = new Date(order.created_at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f4f5f7] py-10 lg:py-14">
      <div className="mx-auto max-w-3xl space-y-6 px-4 sm:px-6">
        <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <Badge
            variant={isCancelled ? "rose" : needsUpiPayment ? "amber" : "emerald"}
            className="mb-3"
          >
            {isCancelled
              ? "Order Cancelled"
              : needsUpiPayment
              ? "Payment Pending"
              : "Order Confirmed"}
          </Badge>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">
            {isCancelled
              ? "This order has been cancelled"
              : needsUpiPayment
              ? "Complete your UPI payment"
              : `Thank you, ${order.shipping_name}!`}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            {isCancelled
              ? "Product stock has been restored automatically. You can place a new order anytime."
              : needsUpiPayment
              ? "Your order is saved with stock reserved. Complete UPI payment via Razorpay below to confirm fulfillment."
              : "Your order has been securely saved and stock has been reserved. Keep your Order ID below for tracking."}
          </p>

          <div className="mx-auto mt-5 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-[#f7f7f5] px-5 py-3">
            <span className="text-xs font-medium text-slate-500 uppercase">
              Order ID
            </span>
            <span className="font-mono text-base font-extrabold text-slate-950">
              {order.order_number}
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-medium text-slate-600">
              {placedDate}
            </span>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-950">
              <MapPin className="h-4 w-4 text-blue-700" />
              Delivery Details
            </h2>
            <p className="text-sm font-semibold text-slate-900">
              {order.shipping_name}
            </p>
            <p className="text-xs leading-relaxed text-slate-600">
              {addrLine || "—"}
            </p>
            {order.shipping_phone && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                {order.shipping_phone}
              </p>
            )}
            <p className="text-xs text-slate-500">{order.shipping_email}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-950">
              <Banknote className="h-4 w-4 text-emerald-700" />
              Payment &amp; Status
            </h2>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Payment Method</span>
              <span className="font-bold text-slate-950">
                {order.payment_method === "cod"
                  ? "Cash on Delivery (COD)"
                  : order.payment_method === "upi"
                  ? "UPI (Razorpay)"
                  : order.payment_method.toUpperCase()}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Payment Status</span>
              <Badge
                variant={
                  isPaid
                    ? "emerald"
                    : order.payment_status === "failed" ||
                      order.payment_status === "cancelled"
                    ? "rose"
                    : "amber"
                }
                className="capitalize"
              >
                {order.payment_status.replaceAll("_", " ")}
              </Badge>
            </div>
            {paymentRecord?.razorpay_payment_id && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Transaction ID</span>
                <span className="font-mono text-[11px] font-semibold text-slate-800">
                  {paymentRecord.razorpay_payment_id}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Order Status</span>
              <Badge
                variant={
                  isCancelled
                    ? "rose"
                    : order.status === "delivered"
                    ? "emerald"
                    : "blue"
                }
                className="capitalize"
              >
                {order.status}
              </Badge>
            </div>
            {order.notes && (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 whitespace-pre-line">
                {order.notes}
              </p>
            )}
            {order.payment_method === "cod" && !isPaid && !isCancelled && (
              <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <Truck className="h-3.5 w-3.5 shrink-0" />
                Pay {formatCurrency(Number(order.total_amount))} when delivered
              </div>
            )}
            {needsUpiPayment && (
              <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Awaiting verified Razorpay UPI payment confirmation.
              </div>
            )}
          </div>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <Package className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-950">
              Items Ordered (
              {order.order_items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
          </div>

          <ul className="divide-y divide-slate-100">
            {order.order_items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                <img
                  src={item.product_image ?? "/images/product-headphones.png"}
                  alt={item.product_name}
                  className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-950">
                    {item.product_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Qty {item.quantity} × {formatCurrency(Number(item.unit_price))}
                  </p>
                </div>
                <span className="text-sm font-bold text-slate-950">
                  {formatCurrency(Number(item.line_total))}
                </span>
              </li>
            ))}
          </ul>

          <dl className="space-y-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4 text-sm">
            <div className="flex justify-between text-slate-600">
              <dt>Subtotal</dt>
              <dd className="font-medium text-slate-950">
                {formatCurrency(Number(order.subtotal))}
              </dd>
            </div>
            {Number(order.discount_amount) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <dt>Discount</dt>
                <dd className="font-semibold">
                  -{formatCurrency(Number(order.discount_amount))}
                </dd>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <dt>Shipping</dt>
              <dd className="font-medium text-slate-950">
                {Number(order.shipping_amount) === 0
                  ? "Free"
                  : formatCurrency(Number(order.shipping_amount))}
              </dd>
            </div>
            <div className="flex justify-between text-slate-600">
              <dt>Platform Fee</dt>
              <dd className="font-medium text-slate-950">
                {formatCurrency(Number(order.tax_amount))}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-extrabold text-slate-950">
              <dt>Total Amount ({order.payment_method.toUpperCase()})</dt>
              <dd>{formatCurrency(Number(order.total_amount))}</dd>
            </div>
          </dl>
        </section>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {needsUpiPayment && <RetryPaymentButton orderId={order.id} />}
          {canCancel && (
            <CancelOrderButton
              orderId={order.id}
              orderNumber={order.order_number}
              size="lg"
              onCancelled={loadOrder}
            />
          )}
          <Link
            href="/orders"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
          >
            All My Orders
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function OrderConfirmationPage() {
  const params = useParams<{ orderNumber: string }>();
  const orderNumber = params?.orderNumber ?? "";

  return (
    <TabAuthGuard>
      {(user) => (
        <OrderDetailLoader userId={user.id} orderNumber={orderNumber} />
      )}
    </TabAuthGuard>
  );
}
