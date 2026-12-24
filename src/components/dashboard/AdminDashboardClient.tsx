"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  Ban,
  Banknote,
  Box,
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutDashboard,
  Loader2,
  Percent,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import {
  DashboardShell,
  type DashboardNavItem,
} from "@/components/layout/DashboardShell";
import { StatCard } from "@/components/dashboard/StatCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency } from "@/lib/utils";
import type { Tables } from "@/types/database";

interface AdminProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  store_name: string | null;
  is_verified_seller: boolean;
  phone: string | null;
  created_at: string;
}

interface AdminProductRow {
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
}

interface AdminOrderItemRow {
  id: string;
  product_name: string;
  quantity: number;
  line_total: number;
  commission_amount: number;
  seller_earnings: number;
  earnings_status: string;
  fulfillment_status: string;
}

interface AdminOrderRow {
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
  order_items: AdminOrderItemRow[] | unknown;
}

interface AdminPayoutMethodRow {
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
}

type PayoutRow = Tables<"seller_payouts">;
type CommissionRow = Tables<"platform_commissions">;

interface AdminDashboardClientProps {
  admin: { id: string; email: string; fullName: string };
  initialProfiles: AdminProfileRow[];
  initialProducts: AdminProductRow[];
  initialOrders: AdminOrderRow[];
  initialPayouts: PayoutRow[];
  initialPayoutMethods: AdminPayoutMethodRow[];
  initialCommissions: CommissionRow[];
}

function getCoverImage(raw: unknown): string | null {
  if (!Array.isArray(raw)) return null;
  const first = raw.find((item) => typeof item === "string" && item.length > 0);
  return typeof first === "string" ? first : null;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function statusBadgeVariant(status: string) {
  switch (status) {
    case "delivered":
    case "completed":
    case "paid":
    case "cod_collected":
      return "emerald";
    case "shipped":
    case "processing":
      return "blue";
    case "pending":
    case "requested":
    case "refund_pending":
      return "amber";
    default:
      return "rose";
  }
}

export function AdminDashboardClient({
  admin,
  initialProfiles,
  initialProducts,
  initialOrders,
  initialPayouts,
  initialPayoutMethods,
  initialCommissions,
}: AdminDashboardClientProps) {
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState("overview");
  const [profiles, setProfiles] = useState<AdminProfileRow[]>(initialProfiles);
  const [products, setProducts] = useState<AdminProductRow[]>(initialProducts);
  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [payouts, setPayouts] = useState<PayoutRow[]>(initialPayouts);
  const [payoutMethods, setPayoutMethods] =
    useState<AdminPayoutMethodRow[]>(initialPayoutMethods);
  const [commissions, setCommissions] =
    useState<CommissionRow[]>(initialCommissions);

  const [refreshing, setRefreshing] = useState(false);
  const [orderSearch, setOrderSearch] = useState("");
  const [showArchivedOrders, setShowArchivedOrders] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");

  // Action modal states
  const [cancellingOrder, setCancellingOrder] = useState<AdminOrderRow | null>(
    null
  );
  const [cancelReason, setCancelReason] = useState("");
  const [refundingOrder, setRefundingOrder] = useState<AdminOrderRow | null>(
    null
  );
  const [refundReason, setRefundReason] = useState("");
  const [archivingOrder, setArchivingOrder] = useState<AdminOrderRow | null>(
    null
  );
  const [archiveReason, setArchiveReason] = useState("");
  const [deletingOrder, setDeletingOrder] = useState<AdminOrderRow | null>(null);
  const [deletingProduct, setDeletingProduct] =
    useState<AdminProductRow | null>(null);
  const [completingPayout, setCompletingPayout] = useState<PayoutRow | null>(
    null
  );
  const [utrInput, setUtrInput] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Commission form state
  const activeGlobalCommission = useMemo(
    () => commissions.find((c) => c.scope === "global" && c.is_active) ?? null,
    [commissions]
  );
  const [newRate, setNewRate] = useState(
    String(activeGlobalCommission?.commission_rate ?? 10)
  );
  const [rateNotes, setRateNotes] = useState("");
  const [savingRate, setSavingRate] = useState(false);

  const sellerMap = useMemo(
    () =>
      new Map(
        profiles.map((p) => [
          p.id,
          p.store_name || p.full_name || p.email,
        ])
      ),
    [profiles]
  );

  // High-level KPIs
  const totalGmv = useMemo(
    () =>
      orders
        .filter((o) => o.status !== "cancelled" && o.status !== "refunded")
        .reduce((s, o) => s + Number(o.total_amount), 0),
    [orders]
  );

  const pendingPayoutCount = useMemo(
    () =>
      payouts.filter(
        (p) => p.status === "requested" || p.status === "processing"
      ).length,
    [payouts]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const isArchived = Boolean(o.archived_at);
      if (showArchivedOrders !== isArchived) return false;
      if (!q) return true;
      return (
        o.order_number.toLowerCase().includes(q) ||
        o.shipping_name.toLowerCase().includes(q) ||
        o.shipping_email.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, showArchivedOrders]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku ?? "").toLowerCase().includes(q) ||
        (sellerMap.get(p.seller_id) ?? "").toLowerCase().includes(q)
    );
  }, [products, productSearch, sellerMap]);

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.email.toLowerCase().includes(q) ||
        (p.full_name ?? "").toLowerCase().includes(q) ||
        (p.store_name ?? "").toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q)
    );
  }, [profiles, userSearch]);

  const navItems: DashboardNavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "orders", label: "Orders", icon: ShoppingBag, badge: orders.length },
    { id: "products", label: "Products", icon: Box, badge: products.length },
    { id: "users", label: "Users & Sellers", icon: Users, badge: profiles.length },
    { id: "payouts", label: "Payouts", icon: Wallet, badge: pendingPayoutCount },
    { id: "commissions", label: "Commissions", icon: Percent },
  ];

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const supabase = createClient();
      const [pr, pd, or, py, pm, cm] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, full_name, role, store_name, is_verified_seller, phone, created_at")
          .order("created_at", { ascending: false }),
        supabase
          .from("products")
          .select("id, seller_id, name, slug, price, stock_quantity, is_active, images, sku, created_at")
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
      if (pr.data) setProfiles(pr.data);
      if (pd.data) setProducts(pd.data);
      if (or.data) setOrders(or.data);
      if (py.data) setPayouts(py.data);
      if (pm.data) setPayoutMethods(pm.data);
      if (cm.data) setCommissions(cm.data);
      showToast("Admin data synced.");
    } finally {
      setRefreshing(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancellingOrder) return;
    setBusyId(cancellingOrder.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_cancel_order", {
        p_order_id: cancellingOrder.id,
        p_reason: cancelReason.trim() || undefined,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`Order ${cancellingOrder.order_number} cancelled & stock restored.`);
      setCancellingOrder(null);
      setCancelReason("");
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundOrder = async () => {
    if (!refundingOrder) return;
    setBusyId(refundingOrder.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_refund_order", {
        p_order_id: refundingOrder.id,
        p_reason: refundReason.trim() || undefined,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`Order ${refundingOrder.order_number} marked refunded.`);
      setRefundingOrder(null);
      setRefundReason("");
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveOrder = async () => {
    if (!archivingOrder) return;
    setBusyId(archivingOrder.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_archive_order", {
        p_order_id: archivingOrder.id,
        p_reason: archiveReason.trim() || undefined,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`Order ${archivingOrder.order_number} archived safely.`);
      setArchivingOrder(null);
      setArchiveReason("");
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePayoutMethodVerified = async (method: AdminPayoutMethodRow) => {
    setBusyId(method.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_verify_seller_payout_method", {
        p_method_id: method.id,
        p_verified: !method.is_verified,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(
        !method.is_verified
          ? "Payout method verified. Seller can now request payouts."
          : "Payout method verification revoked."
      );
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrder = async () => {
    if (!deletingOrder) return;
    setBusyId(deletingOrder.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_delete_order", {
        p_order_id: deletingOrder.id,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`Order ${deletingOrder.order_number} deleted.`);
      setDeletingOrder(null);
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkCodCollected = async (order: AdminOrderRow) => {
    setBusyId(order.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_mark_cod_collected", {
        p_order_id: order.id,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`COD marked collected for ${order.order_number}. Seller earnings eligible.`);
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProduct = async (product: AdminProductRow) => {
    setBusyId(product.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_toggle_product_active", {
        p_product_id: product.id,
        p_is_active: !product.is_active,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, is_active: !product.is_active } : p
        )
      );
      showToast(
        !product.is_active
          ? `${product.name} published.`
          : `${product.name} hidden from marketplace.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deletingProduct) return;
    setBusyId(deletingProduct.id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_delete_product", {
        p_product_id: deletingProduct.id,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }

      // Best-effort cleanup of Supabase Storage images in product-images bucket
      const imgs = (data as { images?: unknown } | null)?.images;
      if (Array.isArray(imgs)) {
        const marker = "/storage/v1/object/public/product-images/";
        const paths = imgs
          .filter((u): u is string => typeof u === "string" && u.includes(marker))
          .map((u) => decodeURIComponent(u.split(marker)[1]));
        if (paths.length > 0) {
          await supabase.storage.from("product-images").remove(paths);
        }
      }

      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      showToast(`Removed product "${deletingProduct.name}".`);
      setDeletingProduct(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVerifiedSeller = async (seller: AdminProfileRow) => {
    setBusyId(seller.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_toggle_seller_verified", {
        p_seller_id: seller.id,
        p_verified: !seller.is_verified_seller,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === seller.id
            ? { ...p, is_verified_seller: !seller.is_verified_seller }
            : p
        )
      );
      showToast(
        !seller.is_verified_seller
          ? `${seller.store_name || seller.email} verified.`
          : `${seller.store_name || seller.email} unverified.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePayoutTransition = async (
    payout: PayoutRow,
    nextStatus: "processing" | "completed" | "failed",
    utr?: string
  ) => {
    setBusyId(payout.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_update_payout_status", {
        p_payout_id: payout.id,
        p_next_status: nextStatus,
        p_utr_number: utr || undefined,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`Payout ${payout.payout_number} marked ${nextStatus}.`);
      setCompletingPayout(null);
      setUtrInput("");
      await handleRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateCommission = async (e: FormEvent) => {
    e.preventDefault();
    const rate = Number(newRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      showToast("Commission rate must be between 0 and 100.", "info");
      return;
    }
    setSavingRate(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_update_global_commission", {
        p_rate: rate,
        p_notes: rateNotes.trim() || undefined,
      });
      if (error) {
        showToast(error.message, "info");
        return;
      }
      showToast(`Global commission updated to ${rate}%.`);
      setRateNotes("");
      await handleRefresh();
    } finally {
      setSavingRate(false);
    }
  };

  return (
    <DashboardShell
      portalLabel="Admin Console"
      portalBadgeVariant="blue"
      userName={admin.fullName}
      userMeta={admin.email}
      userInitials="AD"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerTitle={
        activeTab === "overview"
          ? "Cartivo Admin Control Center"
          : navItems.find((n) => n.id === activeTab)?.label ?? "Admin Console"
      }
      headerSubtitle="Full moderation & settlement control over orders, seller products, users, payouts, and commission rates."
      headerActions={
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={refreshing}
        >
          <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          <span className="hidden sm:inline">Sync</span>
        </Button>
      }
      switchHref="/products"
      switchLabel="View Marketplace"
    >
      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total GMV"
              value={formatCurrency(totalGmv)}
              change={`${orders.length} total orders`}
              changeType="positive"
              icon={ShoppingBag}
              iconBg="bg-emerald-50 text-emerald-700"
            />
            <StatCard
              label="Total Products"
              value={String(products.length)}
              change={`${products.filter((p) => p.is_active).length} published live`}
              icon={Box}
              iconBg="bg-blue-50 text-blue-700"
            />
            <StatCard
              label="Marketplace Users"
              value={String(profiles.length)}
              change={`${profiles.filter((p) => p.role === "seller").length} sellers · ${profiles.filter((p) => p.role === "customer").length} customers`}
              icon={Users}
              iconBg="bg-slate-100 text-slate-900"
            />
            <StatCard
              label="Commission Rate"
              value={`${Number(activeGlobalCommission?.commission_rate ?? 10)}%`}
              change={`${pendingPayoutCount} payout(s) pending`}
              icon={Percent}
              iconBg="bg-amber-50 text-amber-700"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950">
                  Recent Orders
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("orders")}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Manage all ({orders.length})
                </button>
              </div>
              <ul className="divide-y divide-slate-100">
                {orders.slice(0, 5).map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-bold text-slate-950">
                        {o.order_number}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {o.shipping_name} · {o.payment_method.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-bold text-slate-950">
                        {formatCurrency(Number(o.total_amount))}
                      </span>
                      <Badge
                        variant={statusBadgeVariant(o.status)}
                        className="capitalize"
                      >
                        {o.status}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950">
                  Seller Products
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("products")}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Moderate all ({products.length})
                </button>
              </div>
              <ul className="divide-y divide-slate-100">
                {products.slice(0, 5).map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-950">
                        {p.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {sellerMap.get(p.seller_id) ?? "Seller"} · Stock{" "}
                        {p.stock_quantity}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-slate-950">
                      {formatCurrency(Number(p.price))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* ORDERS TAB */}
      {activeTab === "orders" && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-bold text-slate-950">
                {showArchivedOrders ? "Archived Orders" : "Active Customer Orders"} ({filteredOrders.length})
              </h2>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setShowArchivedOrders(false)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 transition",
                    !showArchivedOrders
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setShowArchivedOrders(true)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 transition",
                    showArchivedOrders
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  Archived
                </button>
              </div>
            </div>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order #, name, email..."
                className="h-9.5 w-full rounded-xl border border-slate-200 pr-3 pl-9 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((order) => {
                  const canCancel =
                    !order.archived_at &&
                    order.status !== "cancelled" &&
                    order.status !== "refunded";
                  const canCollectCod =
                    order.payment_method === "cod" &&
                    order.payment_status === "pending" &&
                    canCancel;
                  const canRefund =
                    !order.archived_at &&
                    order.status !== "refunded" &&
                    (order.payment_status === "paid" ||
                      order.payment_status === "cod_collected" ||
                      order.payment_status === "refund_pending");
                  const hasFinancialRecord =
                    order.payment_status === "paid" ||
                    order.payment_status === "cod_collected" ||
                    order.payment_status === "refund_pending" ||
                    order.payment_status === "refunded" ||
                    order.status === "shipped" ||
                    order.status === "delivered" ||
                    order.status === "refunded";
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-mono text-xs font-bold text-slate-950">
                          {order.order_number}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatDate(order.created_at)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-semibold text-slate-900">
                          {order.shipping_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {order.shipping_email}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-950">
                        {formatCurrency(Number(order.total_amount))}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="space-y-1">
                          <span className="block text-[11px] font-bold uppercase text-slate-700">
                            {order.payment_method}
                          </span>
                          <Badge
                            variant={statusBadgeVariant(order.payment_status)}
                            className="capitalize"
                          >
                            {order.payment_status.replaceAll("_", " ")}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={statusBadgeVariant(order.status)}
                          className="capitalize"
                        >
                          {order.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {canCollectCod && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === order.id}
                              onClick={() => handleMarkCodCollected(order)}
                              className="h-8 px-2.5 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            >
                              <Banknote className="h-3.5 w-3.5" />
                              COD Collected
                            </Button>
                          )}
                          {canCancel && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === order.id}
                              onClick={() => setCancellingOrder(order)}
                              className="h-8 px-2.5 text-xs text-amber-800 border-amber-200 hover:bg-amber-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Cancel
                            </Button>
                          )}
                          {canRefund && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === order.id}
                              onClick={() => setRefundingOrder(order)}
                              className="h-8 px-2.5 text-xs text-blue-700 border-blue-200 hover:bg-blue-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Refund
                            </Button>
                          )}
                          {!order.archived_at && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === order.id}
                              onClick={() => setArchivingOrder(order)}
                              className="h-8 px-2.5 text-xs text-slate-700 border-slate-200 hover:bg-slate-50"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </Button>
                          )}
                          {!hasFinancialRecord && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === order.id}
                              onClick={() => setDeletingOrder(order)}
                              className="h-8 px-2.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* PRODUCTS TAB */}
      {activeTab === "products" && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-950">
              All Seller Products ({filteredProducts.length})
            </h2>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search product, SKU, seller..."
                className="h-9.5 w-full rounded-xl border border-slate-200 pr-3 pl-9 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Product</th>
                  <th className="px-4 py-3">Seller</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((product) => {
                  const cover = getCoverImage(product.images);
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {cover ? (
                            <img
                              src={cover}
                              alt={product.name}
                              className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white object-contain"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                              <Box className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-950">
                              {product.name}
                            </p>
                            <p className="font-mono text-[11px] text-slate-400">
                              {product.sku ?? product.slug}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        {sellerMap.get(product.seller_id) ?? "Unknown"}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-950">
                        {formatCurrency(Number(product.price))}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        {product.stock_quantity}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={product.is_active ? "emerald" : "neutral"}
                        >
                          {product.is_active ? "Published" : "Hidden"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === product.id}
                            onClick={() => handleToggleProduct(product)}
                            className="h-8 px-2.5 text-xs"
                          >
                            {product.is_active ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                Publish
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === product.id}
                            onClick={() => setDeletingProduct(product)}
                            className="h-8 px-2.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* USERS & SELLERS TAB */}
      {activeTab === "users" && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-950">
              All Users &amp; Sellers ({filteredProfiles.length})
            </h2>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search email, name, role..."
                className="h-9.5 w-full rounded-xl border border-slate-200 pr-3 pl-9 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Storefront</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProfiles.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-950">
                        {p.full_name || "—"}
                      </p>
                      <p className="text-xs text-slate-500">{p.email}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        variant={
                          p.role === "admin"
                            ? "blue"
                            : p.role === "seller"
                            ? "emerald"
                            : "neutral"
                        }
                        className="capitalize"
                      >
                        {p.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {p.role === "seller" ? (
                        <span className="inline-flex items-center gap-1">
                          {p.store_name || "Unnamed Store"}
                          {p.is_verified_seller && (
                            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDate(p.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {p.role === "seller" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === p.id}
                          onClick={() => handleToggleVerifiedSeller(p)}
                          className="h-8 px-2.5 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {p.is_verified_seller ? "Unverify" : "Verify Seller"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* PAYOUTS TAB */}
      {activeTab === "payouts" && (
        <div className="space-y-6">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-950">
              Seller Payout Methods ({payoutMethods.length})
            </h2>
            <p className="text-xs text-slate-500">
              Sellers cannot request payouts until their UPI ID or bank account is verified. Changing details resets verification automatically.
            </p>
          </div>
          {payoutMethods.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              No active seller payout methods submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Seller</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Destination</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payoutMethods.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 text-xs font-semibold text-slate-900">
                        {sellerMap.get(m.seller_id) ?? m.seller_id}
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase text-slate-600">
                        {m.method_type === "upi" ? "UPI" : "Bank"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-700">
                        {m.method_type === "upi"
                          ? m.upi_id
                          : `${m.bank_name} · ••••${m.account_number_last4} · ${m.ifsc_code}`}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={m.is_verified ? "emerald" : "amber"}>
                          {m.is_verified ? "Verified" : "Pending Verification"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === m.id}
                          onClick={() => handleTogglePayoutMethodVerified(m)}
                          className="h-8 px-2.5 text-xs"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {m.is_verified ? "Revoke" : "Verify"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-950">
              Seller Payout Requests ({payouts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Payouts require a verified destination and UTR number before being marked completed.
            </p>
          </div>
          {payouts.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-slate-500">
              No seller payout requests yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Payout #</th>
                    <th className="px-4 py-3">Seller</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">UTR / Ref</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payouts.map((pay) => {
                    const finalized =
                      pay.status === "completed" ||
                      pay.status === "failed" ||
                      pay.status === "cancelled";
                    return (
                      <tr key={pay.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-950">
                          {pay.payout_number}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          {sellerMap.get(pay.seller_id) ?? pay.seller_id}
                        </td>
                        <td className="px-4 py-3.5 font-bold text-slate-950">
                          {formatCurrency(Number(pay.amount))}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge
                            variant={statusBadgeVariant(pay.status)}
                            className="capitalize"
                          >
                            {pay.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                          {pay.utr_number ?? pay.razorpay_payout_id ?? "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          {!finalized && (
                            <div className="flex justify-end gap-1.5">
                              {pay.status === "requested" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId === pay.id}
                                  onClick={() =>
                                    handlePayoutTransition(pay, "processing")
                                  }
                                  className="h-8 px-2.5 text-xs"
                                >
                                  Process
                                </Button>
                              )}
                              <Button
                                size="sm"
                                disabled={busyId === pay.id}
                                onClick={() => {
                                  setCompletingPayout(pay);
                                  setUtrInput("");
                                }}
                                className="h-8 bg-emerald-600 px-2.5 text-xs hover:bg-emerald-700"
                              >
                                Complete
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId === pay.id}
                                onClick={() =>
                                  handlePayoutTransition(pay, "failed")
                                }
                                className="h-8 px-2.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                              >
                                Fail
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        </div>
      )}

      {/* COMMISSIONS TAB */}
      {activeTab === "commissions" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleUpdateCommission}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5"
          >
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Global Platform Commission
              </h2>
              <p className="text-xs text-slate-500">
                Applies dynamically to all new orders (existing orders keep their snapshotted rate).
              </p>
            </div>
            <Input
              label="Commission Rate (%)"
              type="number"
              step="0.01"
              min="0"
              max="100"
              required
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
            />
            <Input
              label="Reason / Note (optional)"
              placeholder="e.g. Q1 marketplace rate"
              value={rateNotes}
              onChange={(e) => setRateNotes(e.target.value)}
            />
            <Button type="submit" disabled={savingRate} className="w-full">
              {savingRate && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Commission Rate
            </Button>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-950">
                Commission History
              </h2>
            </div>
            <ul className="divide-y divide-slate-100">
              {commissions.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-950">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {c.notes ?? c.scope} · {formatDate(c.effective_from)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-950">
                      {Number(c.commission_rate)}%
                    </span>
                    <Badge variant={c.is_active ? "emerald" : "neutral"}>
                      {c.is_active ? "Active" : "Archived"}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* CANCEL ORDER MODAL */}
      {cancellingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !busyId && setCancellingOrder(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-950">
              Cancel {cancellingOrder.order_number}?
            </h2>
            <p className="text-xs text-slate-600">
              Stock will be restored automatically, seller earnings voided, and paid orders flagged <code>refund_pending</code>.
            </p>
            <Input
              label="Reason (optional)"
              placeholder="e.g. Duplicate order, customer request, policy issue"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={Boolean(busyId)}
                onClick={() => setCancellingOrder(null)}
              >
                Keep Order
              </Button>
              <Button
                variant="danger"
                disabled={Boolean(busyId)}
                onClick={handleCancelOrder}
              >
                {busyId === cancellingOrder.id && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Cancel Order
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* REFUND ORDER MODAL */}
      {refundingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !busyId && setRefundingOrder(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-950">
              Refund {refundingOrder.order_number}?
            </h2>
            <p className="text-xs text-slate-600">
              Marks payment and order as <code>refunded</code>, voids eligible seller earnings, and restores stock once (skipped automatically if already restored during cancellation).
            </p>
            <Input
              label="Refund reason (optional)"
              placeholder="e.g. Damaged item, return received, Razorpay refund processed"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={Boolean(busyId)}
                onClick={() => setRefundingOrder(null)}
              >
                Cancel
              </Button>
              <Button
                disabled={Boolean(busyId)}
                onClick={handleRefundOrder}
              >
                {busyId === refundingOrder.id && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Confirm Refund
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ARCHIVE ORDER MODAL */}
      {archivingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !busyId && setArchivingOrder(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-950">
              Archive {archivingOrder.order_number}?
            </h2>
            <p className="text-xs text-slate-600">
              Moves this order to the Archived view while permanently preserving its items, payment ledger, and payout history.
            </p>
            <Input
              label="Archive note (optional)"
              placeholder="e.g. Completed historical order, reconciled"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={Boolean(busyId)}
                onClick={() => setArchivingOrder(null)}
              >
                Cancel
              </Button>
              <Button
                disabled={Boolean(busyId)}
                onClick={handleArchiveOrder}
              >
                {busyId === archivingOrder.id && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Archive Order
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE ORDER MODAL */}
      {deletingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !busyId && setDeletingOrder(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-950">
              Delete unpaid order?
            </h2>
            <p className="text-xs text-slate-600">
              Only unpaid, non-settled orders can be deleted. Removes <strong>{deletingOrder.order_number}</strong> permanently and restores stock if not already restored.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={Boolean(busyId)}
                onClick={() => setDeletingOrder(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={Boolean(busyId)}
                onClick={handleDeleteOrder}
              >
                Delete Order
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE PRODUCT MODAL */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !busyId && setDeletingProduct(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-950">
              Remove seller product?
            </h2>
            <p className="text-xs text-slate-600">
              Permanently deletes <strong>{deletingProduct.name}</strong> and its uploaded images from Cartivo.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={Boolean(busyId)}
                onClick={() => setDeletingProduct(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={Boolean(busyId)}
                onClick={handleDeleteProduct}
              >
                Remove Product
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* COMPLETE PAYOUT MODAL (UTR REQUIRED) */}
      {completingPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !busyId && setCompletingPayout(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-950">
              Verify Payout {completingPayout.payout_number}
            </h2>
            <p className="text-xs text-slate-600">
              Enter the verified bank/UPI UTR reference after transferring{" "}
              <strong>{formatCurrency(Number(completingPayout.amount))}</strong>.
            </p>
            <Input
              label="UTR / Transaction Reference"
              required
              placeholder="e.g. UTR1234567890"
              value={utrInput}
              onChange={(e) => setUtrInput(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={Boolean(busyId)}
                onClick={() => setCompletingPayout(null)}
              >
                Cancel
              </Button>
              <Button
                disabled={!utrInput.trim() || Boolean(busyId)}
                className="bg-emerald-600 hover:bg-emerald-700"
                onClick={() =>
                  handlePayoutTransition(
                    completingPayout,
                    "completed",
                    utrInput.trim()
                  )
                }
              >
                Mark Completed
              </Button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
