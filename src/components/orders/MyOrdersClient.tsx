"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Banknote, ChevronRight, Package } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { CancelOrderButton } from "@/components/orders/CancelOrderButton";
import { formatCurrency } from "@/lib/utils";

export interface MyOrderRow {
  id: string;
  order_number: string;
  status: string;
  payment_method: string;
  total_amount: number;
  created_at: string;
  shipping_name: string;
  order_items: Array<{
    id: string;
    product_name: string;
    product_image: string | null;
    quantity: number;
    unit_price: number;
    fulfillment_status: string;
  }>;
}

function statusVariant(status: string) {
  switch (status.toLowerCase()) {
    case "delivered":
      return "emerald";
    case "shipped":
      return "blue";
    case "cancelled":
    case "refunded":
      return "rose";
    default:
      return "amber";
  }
}

export function MyOrdersClient({ initialOrders }: { initialOrders: MyOrderRow[] }) {
  const [orders, setOrders] = useState<MyOrderRow[]>(initialOrders);

  const handleCancelled = (orderId: string) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId
          ? {
              ...order,
              status: "cancelled",
              order_items: order.order_items.map((item) => ({
                ...item,
                fulfillment_status: "cancelled",
              })),
            }
          : order
      )
    );
  };

  if (orders.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f4f4f2] text-slate-400">
          <Package className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">
          No orders yet
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          When you buy a product on Cartivo, it will appear here so you can
          track delivery or cancel it before dispatch.
        </p>
        <Link
          href="/products"
          className="mt-7 inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Start Shopping
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f7f7f5] py-8 lg:py-12">
      <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="border-b border-slate-200 pb-5">
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
            Order History
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-950">
            My Orders
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Select any order to view full details, delivery info, or cancel
            before it ships.
          </p>
        </div>

        <div className="space-y-4">
          {orders.map((order) => {
            const canCancel =
              order.status === "pending" || order.status === "processing";
            const placedDate = new Date(order.created_at).toLocaleDateString(
              "en-US",
              { month: "short", day: "numeric", year: "numeric" }
            );
            const totalItems = order.order_items.reduce(
              (sum, i) => sum + i.quantity,
              0
            );

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md"
              >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-bold text-slate-950">
                      {order.order_number}
                    </span>
                    <span className="text-slate-500">Placed {placedDate}</span>
                    <Badge variant={statusVariant(order.status)} className="capitalize">
                      {order.status}
                    </Badge>
                    <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                      <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                      {order.payment_method.toUpperCase()}
                    </span>
                  </div>
                  <span className="text-sm font-extrabold text-slate-950">
                    {formatCurrency(Number(order.total_amount))}
                  </span>
                </div>

                {/* Items */}
                <Link
                  href={`/orders/${encodeURIComponent(order.order_number)}`}
                  className="block divide-y divide-slate-100 transition-colors hover:bg-slate-50/40"
                >
                  {order.order_items.map((item) => (
                    <div key={item.id} className="flex items-center gap-4 px-5 py-4">
                      <img
                        src={item.product_image ?? "/images/product-headphones.png"}
                        alt={item.product_name}
                        className="h-16 w-16 shrink-0 rounded-xl bg-[#f4f4f2] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-950">
                          {item.product_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          Qty {item.quantity} ×{" "}
                          {formatCurrency(Number(item.unit_price))}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                  ))}
                </Link>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
                  <span className="text-xs text-slate-500">
                    {totalItems} {totalItems === 1 ? "item" : "items"} · Deliver
                    to <strong className="text-slate-800">{order.shipping_name}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {canCancel && (
                      <CancelOrderButton
                        orderId={order.id}
                        orderNumber={order.order_number}
                        onCancelled={handleCancelled}
                      />
                    )}
                    <Link
                      href={`/orders/${encodeURIComponent(order.order_number)}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                    >
                      View Details
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
