"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";
import { createClient } from "@/lib/supabase/client";
import {
  MyOrdersClient,
  type MyOrderRow,
} from "@/components/orders/MyOrdersClient";

function OrdersLoader({ userId }: { userId: string }) {
  const [orders, setOrders] = useState<MyOrderRow[] | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase
      .from("orders")
      .select(
        "id, order_number, status, payment_method, total_amount, created_at, shipping_name, order_items (id, product_name, product_image, quantity, unit_price, fulfillment_status)"
      )
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (!active) return;
        const mapped: MyOrderRow[] = (data ?? []).map((row) => ({
          id: row.id,
          order_number: row.order_number,
          status: row.status,
          payment_method: row.payment_method,
          total_amount: Number(row.total_amount),
          created_at: row.created_at,
          shipping_name: row.shipping_name,
          order_items: Array.isArray(row.order_items)
            ? row.order_items.map((item) => ({
                id: item.id,
                product_name: item.product_name,
                product_image: item.product_image,
                quantity: item.quantity,
                unit_price: Number(item.unit_price),
                fulfillment_status: item.fulfillment_status,
              }))
            : [],
        }));
        setOrders(mapped);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  if (!orders) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#f7f7f5]">
        <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
      </div>
    );
  }

  return <MyOrdersClient initialOrders={orders} />;
}

export default function MyOrdersPage() {
  return (
    <TabAuthGuard>{(user) => <OrdersLoader userId={user.id} />}</TabAuthGuard>
  );
}
