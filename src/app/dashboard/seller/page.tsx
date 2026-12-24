"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/context/AuthContext";
import {
  SellerDashboardClient,
  type SellerOrderItemRow,
} from "@/components/dashboard/SellerDashboardClient";
import type { Tables } from "@/types/database";

type DbProduct = Tables<"products">;
type DbCategory = Tables<"categories">;

export default function SellerDashboardPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    profile: {
      id: string;
      email: string;
      fullName: string;
      storeName: string;
      storeDescription: string;
      phone: string;
    };
    categories: DbCategory[];
    products: DbProduct[];
    orderItems: SellerOrderItemRow[];
  } | null>(null);

  useEffect(() => {
    if (!user || user.role !== "seller") return;
    let active = true;
    const supabase = createClient();

    (async () => {
      const [profileRes, categoriesRes, productsRes, orderItemsRes] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("id, email, full_name, store_name, store_description, phone")
            .eq("id", user.id)
            .single(),
          supabase
            .from("categories")
            .select("*")
            .eq("is_active", true)
            .order("sort_order", { ascending: true }),
          supabase
            .from("products")
            .select("*")
            .eq("seller_id", user.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("order_items")
            .select(
              "id, order_id, product_id, product_name, product_image, quantity, unit_price, line_total, fulfillment_status, selected_variants, created_at, orders (order_number, shipping_name, shipping_email, shipping_phone, shipping_address, created_at)"
            )
            .eq("seller_id", user.id)
            .order("created_at", { ascending: false }),
        ]);

      if (!active) return;

      const mappedOrderItems: SellerOrderItemRow[] = (
        orderItemsRes.data ?? []
      ).map((row) => ({
        id: row.id,
        order_id: row.order_id,
        product_id: row.product_id,
        product_name: row.product_name,
        product_image: row.product_image,
        quantity: row.quantity,
        unit_price: row.unit_price,
        line_total: row.line_total,
        fulfillment_status: row.fulfillment_status,
        selected_variants:
          (row.selected_variants as Record<string, string>) ?? null,
        created_at: row.created_at,
        order: Array.isArray(row.orders)
          ? ((row.orders[0] as SellerOrderItemRow["order"]) ?? null)
          : ((row.orders as SellerOrderItemRow["order"]) ?? null),
      }));

      setData({
        profile: {
          id: user.id,
          email: profileRes.data?.email ?? user.email,
          fullName: profileRes.data?.full_name ?? user.name ?? "",
          storeName:
            profileRes.data?.store_name ?? user.storeName ?? "My Store",
          storeDescription: profileRes.data?.store_description ?? "",
          phone: profileRes.data?.phone ?? "",
        },
        categories: categoriesRes.data ?? [],
        products: productsRes.data ?? [],
        orderItems: mappedOrderItems,
      });
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [user?.id, user?.role]);

  if (loading || !data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#f7f7f5]">
        <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <SellerDashboardClient
      profile={data.profile}
      initialCategories={data.categories}
      initialProducts={data.products}
      initialOrderItems={data.orderItems}
    />
  );
}
