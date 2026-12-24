"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  BarChart3,
  Box,
  Check,
  DollarSign,
  Eye,
  EyeOff,
  LayoutDashboard,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  DashboardShell,
  type DashboardNavItem,
} from "@/components/layout/DashboardShell";
import { StatCard } from "@/components/dashboard/StatCard";
import { SellerProductModal } from "@/components/dashboard/SellerProductModal";
import { SellerEarningsPanel } from "@/components/dashboard/SellerEarningsPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useCurrency } from "@/context/CurrencyContext";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency } from "@/lib/utils";
import type { Tables } from "@/types/database";

type DbProduct = Tables<"products">;
type DbCategory = Tables<"categories">;

export interface SellerOrderItemRow {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  fulfillment_status: string;
  selected_variants: Record<string, string> | null;
  created_at: string;
  order: {
    order_number: string;
    shipping_name: string;
    shipping_email: string;
    shipping_phone: string | null;
    shipping_address: Record<string, string> | null;
    created_at: string;
  } | null;
}

export interface SellerProfileInfo {
  id: string;
  email: string;
  fullName: string;
  storeName: string;
  storeDescription: string;
  phone: string;
}

interface SellerDashboardClientProps {
  profile: SellerProfileInfo;
  initialCategories: DbCategory[];
  initialProducts: DbProduct[];
  initialOrderItems: SellerOrderItemRow[];
}

type SellerOrderStatus = "processing" | "shipped" | "delivered";

const ALL_ORDER_STATUSES = [
  "pending",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;

const SELLER_ALLOWED_TRANSITIONS: Record<string, SellerOrderStatus[]> = {
  pending: ["processing", "shipped"],
  processing: ["shipped", "delivered"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  refunded: [],
};

function statusBadgeVariant(status: string) {
  switch (status) {
    case "delivered":
      return "emerald";
    case "shipped":
      return "blue";
    case "processing":
    case "pending":
      return "amber";
    default:
      return "rose";
  }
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

function formatAddress(addr: Record<string, string> | null): string {
  if (!addr) return "—";
  return [addr.street, addr.city, addr.state, addr.postalCode, addr.country]
    .filter(Boolean)
    .join(", ");
}

export function SellerDashboardClient({
  profile,
  initialCategories,
  initialProducts,
  initialOrderItems,
}: SellerDashboardClientProps) {
  const { showToast } = useToast();
  const { meta: currencyMeta } = useCurrency();

  const usdToLocalInput = (usd: number) => {
    const converted = usd * currencyMeta.rateFromUsd;
    return currencyMeta.decimals === 0
      ? String(Math.round(converted))
      : String(Math.round(converted * 100) / 100);
  };

  const localToUsd = (localAmount: number) =>
    Math.round((localAmount / currencyMeta.rateFromUsd) * 100) / 100;

  const [activeTab, setActiveTab] = useState("overview");
  const [products, setProducts] = useState<DbProduct[]>(initialProducts);
  const [orderItems, setOrderItems] =
    useState<SellerOrderItemRow[]>(initialOrderItems);
  const [categories] = useState<DbCategory[]>(initialCategories);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "draft" | "low"
  >("all");
  const [refreshing, setRefreshing] = useState(false);

  // Modal state for Add / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<DbProduct | null>(null);

  // Inline quick price/stock edit state
  const [quickEdits, setQuickEdits] = useState<
    Record<string, { price: string; stock: string }>
  >({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<DbProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Store settings state
  const [fullName, setFullName] = useState(profile.fullName);
  const [storeName, setStoreName] = useState(profile.storeName);
  const [storeDescription, setStoreDescription] = useState(
    profile.storeDescription
  );
  const [phone, setPhone] = useState(profile.phone);
  const [savingSettings, setSavingSettings] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  // Real metrics derived from Supabase rows
  const totalRevenue = useMemo(
    () =>
      orderItems
        .filter(
          (item) =>
            item.fulfillment_status !== "cancelled" &&
            item.fulfillment_status !== "refunded"
        )
        .reduce((sum, item) => sum + Number(item.line_total), 0),
    [orderItems]
  );

  const pendingOrdersCount = useMemo(
    () =>
      orderItems.filter(
        (item) =>
          item.fulfillment_status === "pending" ||
          item.fulfillment_status === "processing"
      ).length,
    [orderItems]
  );

  const activeProductsCount = useMemo(
    () => products.filter((p) => p.is_active).length,
    [products]
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock_quantity <= 5).length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.sku ?? "").toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (statusFilter === "active") return p.is_active;
      if (statusFilter === "draft") return !p.is_active;
      if (statusFilter === "low") return p.stock_quantity <= 5;
      return true;
    });
  }, [products, searchQuery, statusFilter]);

  const statusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of ALL_ORDER_STATUSES) counts[s] = 0;
    for (const item of orderItems) {
      counts[item.fulfillment_status] =
        (counts[item.fulfillment_status] ?? 0) + 1;
    }
    return counts;
  }, [orderItems]);

  const navItems: DashboardNavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "products", label: "Products", icon: Box, badge: products.length },
    {
      id: "orders",
      label: "Orders",
      icon: ShoppingBag,
      badge: pendingOrdersCount,
    },
    { id: "earnings", label: "Earnings & Payouts", icon: Wallet },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "settings", label: "Store Settings", icon: Settings },
  ];

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const supabase = createClient();
      const [prodRes, ordRes] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("seller_id", profile.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("order_items")
          .select(
            "id, order_id, product_id, product_name, product_image, quantity, unit_price, line_total, fulfillment_status, selected_variants, created_at, orders (order_number, shipping_name, shipping_email, shipping_phone, shipping_address, created_at)"
          )
          .eq("seller_id", profile.id)
          .order("created_at", { ascending: false }),
      ]);

      if (prodRes.error) throw new Error(prodRes.error.message);
      if (ordRes.error) throw new Error(ordRes.error.message);

      setProducts(prodRes.data ?? []);
      setOrderItems(
        (ordRes.data ?? []).map((row) => ({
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
            ? (row.orders[0] as SellerOrderItemRow["order"]) ?? null
            : (row.orders as SellerOrderItemRow["order"]) ?? null,
        }))
      );
      showToast("Dashboard synced with Supabase");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to refresh data",
        "info"
      );
    } finally {
      setRefreshing(false);
    }
  };

  const openCreateModal = () => {
    setEditingProduct(null);
    setModalOpen(true);
  };

  const openEditModal = (product: DbProduct) => {
    setEditingProduct(product);
    setModalOpen(true);
  };

  const handleProductSaved = (saved: DbProduct, mode: "create" | "edit") => {
    if (mode === "create") {
      setProducts((prev) => [saved, ...prev]);
      showToast(`Created "${saved.name}" in your catalog`);
    } else {
      setProducts((prev) =>
        prev.map((p) => (p.id === saved.id ? saved : p))
      );
      setQuickEdits((prev) => {
        const next = { ...prev };
        delete next[saved.id];
        return next;
      });
      showToast(`Updated "${saved.name}"`);
    }
    setActiveTab("products");
  };

  const handleQuickEditChange = (
    product: DbProduct,
    field: "price" | "stock",
    value: string
  ) => {
    setQuickEdits((prev) => ({
      ...prev,
      [product.id]: {
        price:
          field === "price"
            ? value
            : prev[product.id]?.price ?? usdToLocalInput(Number(product.price)),
        stock:
          field === "stock"
            ? value
            : prev[product.id]?.stock ?? String(product.stock_quantity),
      },
    }));
  };

  const handleSaveQuickEdit = async (product: DbProduct) => {
    const draft = quickEdits[product.id];
    if (!draft) return;
    const nextPrice = Number(draft.price);
    const nextStock = Math.floor(Number(draft.stock));
    if (
      Number.isNaN(nextPrice) ||
      nextPrice < 0 ||
      Number.isNaN(nextStock) ||
      nextStock < 0
    ) {
      showToast("Price and stock must be 0 or higher", "info");
      return;
    }

    setSavingRowId(product.id);
    try {
      const supabase = createClient();
      const baseUsdPrice = localToUsd(nextPrice);
      const { data, error } = await supabase
        .from("products")
        .update({ price: baseUsdPrice, stock_quantity: nextStock })
        .eq("id", product.id)
        .eq("seller_id", profile.id)
        .select("*")
        .single();

      if (error) throw new Error(error.message);

      setProducts((prev) => prev.map((p) => (p.id === data.id ? data : p)));
      setQuickEdits((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      showToast(`Updated price/stock for "${product.name}"`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not update product",
        "info"
      );
    } finally {
      setSavingRowId(null);
    }
  };

  const handleToggleActive = async (product: DbProduct) => {
    setSavingRowId(product.id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("products")
        .update({ is_active: !product.is_active })
        .eq("id", product.id)
        .eq("seller_id", profile.id)
        .select("*")
        .single();

      if (error) throw new Error(error.message);
      setProducts((prev) => prev.map((p) => (p.id === data.id ? data : p)));
      showToast(
        data.is_active
          ? `"${data.name}" is now published`
          : `"${data.name}" moved to draft`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not update status",
        "info"
      );
    } finally {
      setSavingRowId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingProduct) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", deletingProduct.id)
        .eq("seller_id", profile.id);

      if (error) throw new Error(error.message);

      // Best-effort cleanup of uploaded Supabase Storage files for this product
      const marker = "/storage/v1/object/public/product-images/";
      const imageUrls = Array.isArray(deletingProduct.images)
        ? deletingProduct.images.filter((u): u is string => typeof u === "string")
        : [];
      const storagePaths = imageUrls
        .map((url) => {
          const idx = url.indexOf(marker);
          return idx !== -1
            ? decodeURIComponent(url.slice(idx + marker.length))
            : null;
        })
        .filter(
          (path): path is string =>
            Boolean(path) && path!.startsWith(`${profile.id}/`)
        );

      if (storagePaths.length > 0) {
        await supabase.storage.from("product-images").remove(storagePaths);
      }

      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      showToast(`Deleted "${deletingProduct.name}"`, "info");
      setDeletingProduct(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not delete product",
        "info"
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleUpdateOrderStatus = async (
    orderItemId: string,
    status: SellerOrderStatus
  ) => {
    setUpdatingOrderId(orderItemId);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc(
        "seller_update_order_item_status",
        {
          p_order_item_id: orderItemId,
          p_next_status: status,
        }
      );

      if (error) throw new Error(error.message);
      const result = data as {
        id: string;
        fulfillment_status: string;
      } | null;
      setOrderItems((prev) =>
        prev.map((item) =>
          item.id === (result?.id ?? orderItemId)
            ? {
                ...item,
                fulfillment_status: result?.fulfillment_status ?? status,
              }
            : item
        )
      );
      showToast(`Order item marked as ${status}`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update fulfillment status",
        "info"
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim() || null,
          store_name: storeName.trim() || null,
          store_description: storeDescription.trim() || null,
          phone: phone.trim() || null,
        })
        .eq("id", profile.id);

      if (error) throw new Error(error.message);
      showToast("Store settings saved to Supabase");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not save settings",
        "info"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const displayName = storeName || fullName || profile.email;
  const initials = displayName
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <DashboardShell
      portalLabel="Seller Studio"
      portalBadgeVariant="emerald"
      userName={displayName}
      userMeta={profile.email}
      userInitials={initials || "SV"}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerTitle={
        activeTab === "overview"
          ? "Seller Dashboard"
          : navItems.find((n) => n.id === activeTab)?.label ?? "Seller Studio"
      }
      headerSubtitle="Manage your live Supabase product catalog, images, inventory, and order fulfillment."
      headerActions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="Refresh dashboard data"
          >
            <RefreshCw
              className={cn("h-4 w-4", refreshing && "animate-spin")}
            />
            <span className="hidden sm:inline">Sync</span>
          </Button>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </div>
      }
      switchHref="/products"
      switchLabel="View Marketplace"
    >
      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Revenue"
              value={formatCurrency(totalRevenue)}
              change="Excludes cancelled & refunded"
              changeType="positive"
              icon={DollarSign}
              iconBg="bg-emerald-50 text-emerald-700"
            />
            <StatCard
              label="Orders Received"
              value={String(orderItems.length)}
              change={`${pendingOrdersCount} awaiting fulfillment`}
              changeType={pendingOrdersCount > 0 ? "positive" : "neutral"}
              icon={PackageCheck}
              iconBg="bg-blue-50 text-blue-700"
            />
            <StatCard
              label="Product Listings"
              value={String(products.length)}
              change={`${activeProductsCount} published live`}
              icon={Box}
              iconBg="bg-slate-100 text-slate-900"
            />
            <StatCard
              label="Low Stock Alerts"
              value={String(lowStockCount)}
              change="5 or fewer units left"
              changeType={lowStockCount > 0 ? "negative" : "neutral"}
              icon={TrendingUp}
              iconBg="bg-amber-50 text-amber-700"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Recent Products */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950">
                  Your Recent Products
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("products")}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Manage all ({products.length})
                </button>
              </div>

              {products.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-[#f7f7f5] px-5 py-10 text-center">
                  <Box className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2.5 text-sm font-bold text-slate-900">
                    No products listed yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Upload your first product and images straight to Supabase.
                  </p>
                  <Button size="sm" className="mt-4" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" />
                    Add First Product
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {products.slice(0, 5).map((product) => {
                    const cover = getCoverImage(product.images);
                    return (
                      <li
                        key={product.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {cover ? (
                            <img
                              src={cover}
                              alt={product.name}
                              className="h-11 w-11 shrink-0 rounded-xl bg-[#f4f4f2] object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f4f4f2] text-slate-400">
                              <Box className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-950">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              Stock: {product.stock_quantity} ·{" "}
                              {product.is_active ? "Published" : "Draft"}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-sm font-bold text-slate-950">
                            {formatCurrency(Number(product.price))}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            aria-label={`Edit ${product.name}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Recent Seller Orders */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950">
                  Recent Orders
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("orders")}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  View all
                </button>
              </div>
              {orderItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-[#f7f7f5] px-5 py-10 text-center">
                  <ShoppingBag className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-bold text-slate-900">
                    No customer orders yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Orders containing your products will appear here automatically.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {orderItems.slice(0, 5).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950">
                          {item.order?.shipping_name ?? "Customer"}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {item.product_name} × {item.quantity}
                        </p>
                      </div>
                      <div className="shrink-0 space-y-1 text-right">
                        <p className="text-sm font-bold text-slate-950">
                          {formatCurrency(Number(item.line_total))}
                        </p>
                        <Badge
                          variant={statusBadgeVariant(item.fulfillment_status)}
                        >
                          {item.fulfillment_status}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* PRODUCTS INVENTORY TAB */}
      {activeTab === "products" && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by product name or SKU..."
                  className="h-9.5 w-full rounded-xl border border-slate-200 pr-3 pl-9 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "All" },
                  { id: "active", label: "Published" },
                  { id: "draft", label: "Draft" },
                  { id: "low", label: "Low Stock" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id as typeof statusFilter)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                      statusFilter === f.id
                        ? "bg-slate-950 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add Product
            </Button>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <Box className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-base font-bold text-slate-950">
                {products.length === 0
                  ? "Your catalog is empty"
                  : "No matching products"}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {products.length === 0
                  ? "Create your first product with images, pricing, and stock."
                  : "Try adjusting your search query or status filter."}
              </p>
              {products.length === 0 && (
                <Button className="mt-5" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  Add New Product
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Product</th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Price ({currencyMeta.symbol})</th>
                    <th className="px-5 py-3">Stock</th>
                    <th className="px-5 py-3">Visibility</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((product) => {
                    const cover = getCoverImage(product.images);
                    const draft = quickEdits[product.id];
                    const isDirty = Boolean(draft);
                    const isSaving = savingRowId === product.id;

                    return (
                      <tr key={product.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            {cover ? (
                              <img
                                src={cover}
                                alt={product.name}
                                className="h-11 w-11 shrink-0 rounded-xl bg-[#f4f4f2] object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f4f4f2] text-slate-400">
                                <Box className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="line-clamp-1 font-semibold text-slate-950">
                                {product.name}
                              </p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {product.sku || product.slug}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {product.category_id
                            ? categoryMap.get(product.category_id) ?? "—"
                            : "Uncategorized"}
                        </td>
                        <td className="px-5 py-3.5">
                          <input
                            type="number"
                            min="0"
                            step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                            aria-label={`Price for ${product.name}`}
                            value={draft?.price ?? usdToLocalInput(Number(product.price))}
                            onChange={(e) =>
                              handleQuickEditChange(
                                product,
                                "price",
                                e.target.value
                              )
                            }
                            className="h-9 w-28 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-950 focus:border-slate-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`Stock for ${product.name}`}
                              value={
                                draft?.stock ?? String(product.stock_quantity)
                              }
                              onChange={(e) =>
                                handleQuickEditChange(
                                  product,
                                  "stock",
                                  e.target.value
                                )
                              }
                              className={cn(
                                "h-9 w-20 rounded-lg border bg-white px-2.5 text-sm font-semibold focus:border-slate-900 focus:outline-none",
                                product.stock_quantity <= 5
                                  ? "border-amber-300 text-amber-800"
                                  : "border-slate-200 text-slate-950"
                              )}
                            />
                            {isDirty && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleSaveQuickEdit(product)}
                                title="Save price and stock"
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                              >
                                {isSaving ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                Save
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleToggleActive(product)}
                            className="inline-flex items-center gap-1.5"
                            title="Toggle published visibility"
                          >
                            <Badge
                              variant={product.is_active ? "emerald" : "neutral"}
                            >
                              {product.is_active ? (
                                <Eye className="h-3 w-3" />
                              ) : (
                                <EyeOff className="h-3 w-3" />
                              )}
                              {product.is_active ? "Published" : "Draft"}
                            </Badge>
                          </button>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit ${product.name}`}
                              onClick={() => openEditModal(product)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-950"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${product.name}`}
                              onClick={() => setDeletingProduct(product)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ORDERS TAB */}
      {activeTab === "orders" && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Customer Orders
              </h2>
              <p className="text-xs text-slate-500">
                Only order line items linked to your seller ID are shown here.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
              Refresh
            </Button>
          </div>

          {orderItems.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <ShoppingBag className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-base font-bold text-slate-950">
                No orders yet
              </p>
              <p className="mt-1 text-sm text-slate-500">
                When customers buy your products, their orders and shipping
                details will appear here for fulfillment.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Order &amp; Date</th>
                    <th className="px-5 py-3">Product</th>
                    <th className="px-5 py-3">Customer &amp; Shipping</th>
                    <th className="px-5 py-3">Total</th>
                    <th className="px-5 py-3">Fulfillment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-mono text-xs font-semibold text-slate-950">
                          {item.order?.order_number ?? item.order_id.slice(0, 8)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDate(item.created_at)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {item.product_image ? (
                            <img
                              src={item.product_image}
                              alt={item.product_name}
                              className="h-10 w-10 shrink-0 rounded-lg bg-[#f4f4f2] object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f4f4f2] text-slate-400">
                              <Box className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <p className="font-semibold text-slate-950">
                              {item.product_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              Qty {item.quantity} ×{" "}
                              {formatCurrency(Number(item.unit_price))}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 max-w-[260px]">
                        <p className="font-semibold text-slate-950">
                          {item.order?.shipping_name ?? "Customer"}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {item.order?.shipping_email ?? "—"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">
                          {formatAddress(item.order?.shipping_address ?? null)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 font-bold text-slate-950">
                        {formatCurrency(Number(item.line_total))}
                      </td>
                      <td className="px-5 py-3.5">
                        {(() => {
                          const nextOptions =
                            SELLER_ALLOWED_TRANSITIONS[item.fulfillment_status] ?? [];
                          const isLocked = nextOptions.length === 0;
                          if (isLocked) {
                            return (
                              <Badge
                                variant={statusBadgeVariant(item.fulfillment_status)}
                                className="capitalize"
                              >
                                {item.fulfillment_status}
                              </Badge>
                            );
                          }
                          return (
                            <div className="flex items-center gap-2">
                              <select
                                value={item.fulfillment_status}
                                disabled={updatingOrderId === item.id}
                                aria-label={`Fulfillment status for ${item.product_name}`}
                                onChange={(e) => {
                                  const next = e.target.value as SellerOrderStatus;
                                  if (next !== item.fulfillment_status) {
                                    handleUpdateOrderStatus(item.id, next);
                                  }
                                }}
                                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold capitalize text-slate-800 focus:border-slate-900 focus:outline-none disabled:opacity-60"
                              >
                                <option value={item.fulfillment_status} disabled>
                                  {item.fulfillment_status}
                                </option>
                                {nextOptions.map((status) => (
                                  <option key={status} value={status}>
                                    {status}
                                  </option>
                                ))}
                              </select>
                              {updatingOrderId === item.id && (
                                <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ANALYTICS TAB */}
      {activeTab === "analytics" && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-950">
              Fulfillment Breakdown
            </h2>
            <div className="space-y-3">
              {ALL_ORDER_STATUSES.map((status) => {
                const count = statusBreakdown[status] ?? 0;
                const pct =
                  orderItems.length > 0
                    ? Math.round((count / orderItems.length) * 100)
                    : 0;
                return (
                  <div key={status} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="capitalize text-slate-700">{status}</span>
                      <span className="text-slate-950">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-slate-950 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-950">
              Catalog Summary
            </h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-3">
                <dt className="text-slate-600">Total Listings</dt>
                <dd className="font-bold text-slate-950">{products.length}</dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate-600">Published Products</dt>
                <dd className="font-bold text-emerald-700">
                  {activeProductsCount}
                </dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate-600">Draft Products</dt>
                <dd className="font-bold text-slate-950">
                  {products.length - activeProductsCount}
                </dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate-600">Total Units in Stock</dt>
                <dd className="font-bold text-slate-950">
                  {products.reduce((sum, p) => sum + p.stock_quantity, 0)}
                </dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate-600">Inventory Value</dt>
                <dd className="font-bold text-slate-950">
                  {formatCurrency(
                    products.reduce(
                      (sum, p) => sum + Number(p.price) * p.stock_quantity,
                      0
                    )
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* EARNINGS & PAYOUTS TAB */}
      {activeTab === "earnings" && <SellerEarningsPanel />}

      {/* SETTINGS TAB */}
      {activeTab === "settings" && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <div>
            <h2 className="text-base font-bold text-slate-950">
              Storefront Profile
            </h2>
            <p className="text-xs text-slate-500">
              Saved directly to your authenticated Supabase profile.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              label="Phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <Input
            label="Storefront name"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
          />
          <div className="space-y-1.5">
            <label
              htmlFor="store-description"
              className="block text-sm font-medium text-slate-800"
            >
              Store description
            </label>
            <textarea
              id="store-description"
              rows={3}
              value={storeDescription}
              onChange={(e) => setStoreDescription(e.target.value)}
              placeholder="Tell shoppers what makes your brand unique..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="pt-2">
            <Button type="submit" disabled={savingSettings}>
              {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
              {savingSettings ? "Saving..." : "Save Store Settings"}
            </Button>
          </div>
        </form>
      )}

      {/* ADD / EDIT PRODUCT MODAL */}
      <SellerProductModal
        open={modalOpen}
        sellerId={profile.id}
        categories={categories}
        editingProduct={editingProduct}
        onClose={() => setModalOpen(false)}
        onSaved={handleProductSaved}
      />

      {/* DELETE CONFIRMATION MODAL */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !deleting && setDeletingProduct(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-950">
              Delete product?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This will permanently remove{" "}
              <strong className="text-slate-950">{deletingProduct.name}</strong>{" "}
              and its uploaded images from Supabase.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={deleting}
                onClick={() => setDeletingProduct(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                {deleting ? "Deleting..." : "Delete Product"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
