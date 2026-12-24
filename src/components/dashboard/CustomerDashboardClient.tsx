"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CreditCard,
  Heart,
  LayoutDashboard,
  MapPin,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  User,
} from "lucide-react";
import {
  DashboardShell,
  type DashboardNavItem,
} from "@/components/layout/DashboardShell";
import { StatCard } from "@/components/dashboard/StatCard";
import { AddressMapPickerModal } from "@/components/address/AddressMapPickerModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency } from "@/lib/utils";
import type { Address, Order } from "@/types";

function orderStatusVariant(status: Order["status"]) {
  switch (status) {
    case "Delivered":
      return "emerald";
    case "Shipped":
      return "blue";
    case "Processing":
      return "amber";
    case "Cancelled":
      return "rose";
  }
}

export function CustomerDashboardClient() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") ?? "overview";
  const [activeTab, setActiveTab] = useState(initialTab);
  const { user, updateProfile } = useAuth();
  const {
    wishlistProducts,
    orders,
    addresses,
    toggleWishlist,
    addToCart,
    addAddress,
    updateAddress,
    removeAddress,
    setDefaultAddress,
    refreshOrders,
    itemCount,
  } = useCart();
  const { showToast } = useToast();

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam) setActiveTab(tabParam);
  }, [searchParams]);

  const [profileName, setProfileName] = useState(user?.name ?? "");
  const [profileEmail, setProfileEmail] = useState(user?.email ?? "");
  const [profilePhone, setProfilePhone] = useState("");

  // Add / Edit Address modal state
  const [addrModalOpen, setAddrModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [addrLabel, setAddrLabel] = useState("Office");
  const [addrStreet, setAddrStreet] = useState("");
  const [addrCity, setAddrCity] = useState("");
  const [addrState, setAddrState] = useState("");
  const [addrZip, setAddrZip] = useState("");

  useEffect(() => {
    if (user) {
      setProfileName(user.name);
      setProfileEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    refreshOrders();
  }, [refreshOrders]);

  const totalSpent = orders.reduce((sum, o) => sum + o.total, 0);
  const initials = (profileName.trim() || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const navItems: DashboardNavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "orders",
      label: "My Orders",
      icon: Package,
      badge: orders.length,
    },
    {
      id: "wishlist",
      label: "Wishlist",
      icon: Heart,
      badge: wishlistProducts.length,
    },
    { id: "addresses", label: "Addresses", icon: MapPin },
    { id: "profile", label: "Profile Settings", icon: User },
  ];

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    await updateProfile({ name: profileName.trim() });
    showToast("Profile changes saved");
  };

  const handleCreateAddress = (e: FormEvent) => {
    e.preventDefault();
    addAddress({
      label: addrLabel.trim() || "Home",
      fullName: profileName,
      street: addrStreet.trim(),
      city: addrCity.trim(),
      state: addrState.trim(),
      postalCode: addrZip.trim(),
      country: "United States",
      phone: profilePhone,
      isDefault: addresses.length === 0,
    });
    setAddrStreet("");
    setAddrCity("");
    setAddrState("");
    setAddrZip("");
    setAddrModalOpen(false);
  };

  return (
    <DashboardShell
      portalLabel="Customer Portal"
      portalBadgeVariant="blue"
      userName={profileName}
      userMeta="Verified Buyer · Cartivo"
      userInitials={initials || "AR"}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerTitle={
        activeTab === "overview"
          ? `Welcome back, ${profileName.split(" ")[0]}`
          : navItems.find((n) => n.id === activeTab)?.label ?? "Dashboard"
      }
      headerSubtitle="Track orders, manage saved items, and update your shipping details."
      headerActions={
        <Link
          href="/cart"
          className="inline-flex h-9 items-center gap-2 rounded-xl bg-slate-950 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          Cart ({itemCount})
        </Link>
      }
      switchHref="/products"
      switchLabel="Browse Marketplace"
    >
      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Orders"
              value={String(orders.length)}
              change={`${orders.filter((o) => o.status === "Shipped" || o.status === "Processing").length} active order(s)`}
              changeType="positive"
              icon={Package}
              iconBg="bg-blue-50 text-blue-700"
            />
            <StatCard
              label="Total Spent"
              value={formatCurrency(totalSpent)}
              change="Across verified sellers"
              icon={CreditCard}
              iconBg="bg-emerald-50 text-emerald-700"
            />
            <StatCard
              label="Saved Wishlist"
              value={String(wishlistProducts.length)}
              change="Ready to add to cart"
              icon={Heart}
              iconBg="bg-rose-50 text-rose-600"
            />
            <StatCard
              label="Saved Addresses"
              value={String(addresses.length)}
              change={
                addresses.find((a) => a.isDefault)
                  ? `Default: ${addresses.find((a) => a.isDefault)?.city}, ${addresses.find((a) => a.isDefault)?.state}`
                  : "Add a shipping address"
              }
              icon={MapPin}
              iconBg="bg-amber-50 text-amber-700"
            />
          </div>

          {/* Recent Orders Table */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-950">Recent Orders</h2>
              <button
                type="button"
                onClick={() => setActiveTab("orders")}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                View all orders
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Order ID</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Items</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {order.id}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{order.date}</td>
                      <td className="px-5 py-3.5 text-slate-700">
                        {order.itemsCount} {order.itemsCount === 1 ? "item" : "items"}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={orderStatusVariant(order.status)}>
                          {order.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold text-slate-950">
                        {formatCurrency(order.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Saved Wishlist Preview */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950">Saved for Later</h2>
              <button
                type="button"
                onClick={() => setActiveTab("wishlist")}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Manage wishlist
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {wishlistProducts.slice(0, 3).map((product) => (
                <div
                  key={product.id}
                  className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5"
                >
                  <img
                    src={product.images[0]}
                    alt={product.name}
                    className="h-16 w-16 shrink-0 rounded-xl bg-[#f4f4f2] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/products/${product.slug}`}
                      className="block truncate text-sm font-semibold text-slate-950 hover:text-blue-700"
                    >
                      {product.name}
                    </Link>
                    <p className="text-sm font-bold text-slate-900">
                      {formatCurrency(product.price)}
                    </p>
                    <button
                      type="button"
                      onClick={() => addToCart(product, 1)}
                      className="mt-1 text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Move to cart
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ORDERS TAB */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span>
                    <strong className="text-slate-900">Order</strong>{" "}
                    <span className="font-mono text-slate-600">{order.id}</span>
                  </span>
                  <span className="text-slate-500">Placed {order.date}</span>
                  <Badge variant={orderStatusVariant(order.status)}>
                    {order.status}
                  </Badge>
                </div>
                <span className="text-sm font-bold text-slate-950">
                  Total: {formatCurrency(order.total)}
                </span>
              </div>

              <ul className="divide-y divide-slate-100">
                {order.items.map((item) => (
                  <li key={item.productId} className="flex items-center gap-4 p-5">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-16 w-16 shrink-0 rounded-xl bg-[#f4f4f2] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-950">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Sold by {item.vendorName} · Qty {item.quantity}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-slate-900">
                      {formatCurrency(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* WISHLIST TAB */}
      {activeTab === "wishlist" && (
        <div>
          {wishlistProducts.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {wishlistProducts.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
                >
                  <Link
                    href={`/products/${product.slug}`}
                    className="aspect-square overflow-hidden bg-[#f4f4f2]"
                  >
                    <img
                      src={product.images[0]}
                      alt={product.name}
                      className="h-full w-full object-cover"
                    />
                  </Link>
                  <div className="flex flex-1 flex-col p-4">
                    <Link
                      href={`/products/${product.slug}`}
                      className="text-sm font-bold text-slate-950 hover:text-blue-700"
                    >
                      {product.name}
                    </Link>
                    <p className="mt-1 text-base font-extrabold text-slate-950">
                      {formatCurrency(product.price)}
                    </p>
                    <div className="mt-4 flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => addToCart(product, 1)}
                      >
                        Add to Cart
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label="Remove from wishlist"
                        onClick={() => toggleWishlist(product.id)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <Heart className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 text-base font-bold text-slate-950">
                Your wishlist is empty
              </p>
              <Link
                href="/products"
                className="mt-4 inline-flex h-10 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white"
              >
                Explore Products
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ADDRESSES TAB */}
      {activeTab === "addresses" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-950">
                    {addr.label}
                  </span>
                  {addr.isDefault && <Badge variant="blue">Default</Badge>}
                </div>
                <p className="text-sm font-medium text-slate-900">
                  {addr.fullName}
                </p>
                <p className="mt-1 text-sm text-slate-600">{addr.street}</p>
                <p className="text-sm text-slate-600">
                  {addr.city}, {addr.state} {addr.postalCode}
                </p>
                <p className="text-sm text-slate-600">{addr.country}</p>
                <p className="mt-2 text-xs text-slate-500">{addr.phone}</p>
              </div>
              <div className="mt-4 flex gap-4 border-t border-slate-100 pt-3 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setEditingAddress(addr);
                    setAddrModalOpen(true);
                  }}
                  className="text-slate-700 hover:text-blue-700 hover:underline"
                >
                  Edit
                </button>
                {!addr.isDefault && (
                  <button
                    type="button"
                    onClick={() => setDefaultAddress(addr.id)}
                    className="text-blue-700 hover:underline"
                  >
                    Set as Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeAddress(addr.id)}
                  className="text-rose-600 hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setEditingAddress(null);
              setAddrModalOpen(true);
            }}
            className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 text-sm font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-950"
          >
            <Plus className="h-5 w-5" />
            Add New Shipping Address
          </button>
        </div>
      )}

      {/* INTERACTIVE MAP ADD / EDIT ADDRESS MODAL */}
      <AddressMapPickerModal
        open={addrModalOpen}
        editingAddress={editingAddress}
        defaultFullName={profileName}
        defaultPhone={profilePhone}
        onClose={() => {
          setAddrModalOpen(false);
          setEditingAddress(null);
        }}
        onSave={(addr) => {
          if (editingAddress) {
            updateAddress(editingAddress.id, addr);
          } else {
            addAddress(addr);
          }
          setEditingAddress(null);
        }}
      />

      {/* PROFILE TAB */}
      {activeTab === "profile" && (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <h2 className="text-base font-bold text-slate-950">
            Account Information
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
            <Input
              label="Phone number"
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value)}
            />
          </div>
          <Input
            label="Email address"
            type="email"
            value={profileEmail}
            onChange={(e) => setProfileEmail(e.target.value)}
          />
          <div className="pt-2">
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      )}
    </DashboardShell>
  );
}
