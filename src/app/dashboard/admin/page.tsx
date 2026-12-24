"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { AdminDashboardClient } from "@/components/dashboard/AdminDashboardClient";
import type { Tables } from "@/types/database";

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<{
    profiles: Array<{
      id: string;
      email: string;
      full_name: string | null;
      role: string;
      store_name: string | null;
      is_verified_seller: boolean;
      phone: string | null;
      created_at: string;
    }>;
    products: Array<{
      id: string;
      seller_id: string;
      name: string;
      slug: string;
      price: number;
      stock_quantity: number;
      is_active: boolean;
      images: unknown;
      sku: string | null;
      created_at: string;
    }>;
    orders: Array<{
      id: string;
      order_number: string;
      customer_id: string;
      status: string;
      payment_method: string;
      payment_status: string;
      subtotal: number;
      total_amount: number;
      shipping_name: string;
      shipping_email: string;
      shipping_phone: string | null;
      notes: string | null;
      archived_at: string | null;
      archive_reason: string | null;
      created_at: string;
      order_items: unknown;
    }>;
    payouts: Tables<"seller_payouts">[];
    payoutMethods: Array<{
      id: string;
      seller_id: string;
      method_type: string;
      label: string | null;
      upi_id: string | null;
      account_holder_name: string | null;
      bank_name: string | null;
      account_number_last4: string | null;
      ifsc_code: string | null;
      is_default: boolean;
      is_verified: boolean;
      verified_at: string | null;
      verified_by: string | null;
      is_active: boolean;
      created_at: string;
    }>;
    commissions: Tables<"platform_commissions">[];
  } | null>(null);

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    let active = true;
    const supabase = createClient();

    (async () => {
      const [
        profilesRes,
        productsRes,
        ordersRes,
        payoutsRes,
        payoutMethodsRes,
        commissionsRes,
      ] = await Promise.all([
          supabase
            .from("profiles")
            .select(
              "id, email, full_name, role, store_name, is_verified_seller, phone, created_at"
            )
            .order("created_at", { ascending: false }),
          supabase
            .from("products")
            .select(
              "id, seller_id, name, slug, price, stock_quantity, is_active, images, sku, created_at"
            )
            .order("created_at", { ascending: false }),
          supabase
            .from("orders")
            .select(
              "id, order_number, customer_id, status, payment_method, payment_status, subtotal, total_amount, shipping_name, shipping_email, shipping_phone, notes, archived_at, archive_reason, created_at, order_items (id, product_name, quantity, line_total, commission_amount, seller_earnings, earnings_status, fulfillment_status)"
            )
            .order("created_at", { ascending: false }),
          supabase
            .from("seller_payouts")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase
            .from("seller_payment_methods")
            .select(
              "id, seller_id, method_type, label, upi_id, account_holder_name, bank_name, account_number_last4, ifsc_code, is_default, is_verified, verified_at, verified_by, is_active, created_at"
            )
            .eq("is_active", true)
            .order("is_verified", { ascending: true })
            .order("created_at", { ascending: false }),
          supabase
            .from("platform_commissions")
            .select("*")
            .order("is_active", { ascending: false })
            .order("effective_from", { ascending: false }),
        ]);

      if (!active) return;

      setState({
        profiles: profilesRes.data ?? [],
        products: productsRes.data ?? [],
        orders: ordersRes.data ?? [],
        payouts: payoutsRes.data ?? [],
        payoutMethods: payoutMethodsRes.data ?? [],
        commissions: commissionsRes.data ?? [],
      });
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [user?.id, user?.role]);

  if (loading || !state || !user) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#f7f7f5]">
        <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <AdminDashboardClient
      admin={{
        id: user.id,
        email: user.email,
        fullName: user.name || "Cartivo Admin",
      }}
      initialProfiles={state.profiles}
      initialProducts={state.products}
      initialOrders={state.orders}
      initialPayouts={state.payouts}
      initialPayoutMethods={state.payoutMethods}
      initialCommissions={state.commissions}
    />
  );
}
