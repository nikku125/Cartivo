"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Heart,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  User,
  X,
} from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useCurrency } from "@/context/CurrencyContext";
import { useToast } from "@/components/ui/Toast";
import { CURRENCY_LIST } from "@/lib/currency";
import { cn, formatCurrency } from "@/lib/utils";
import type { Category, Product } from "@/types";

const NAV_LINKS = [
  { label: "Shop", href: "/products" },
  { label: "Categories", href: "/categories" },
  { label: "Sellers", href: "/#vendors" },
  { label: "Sell on Cartivo", href: "/dashboard/seller" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount, wishlistIds } = useCart();
  const { user, signOut } = useAuth();
  const { currency, meta: currencyMeta, detectedSource, setCurrency, resetToAuto } = useCurrency();
  const { showToast } = useToast();

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Load lightweight category list lazily ONLY when the mobile drawer opens on storefront routes
  useEffect(() => {
    if (pathname.startsWith("/dashboard") || !mobileOpen || categories.length > 0) {
      return;
    }
    fetch("/api/catalog?scope=categories")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { categories?: Category[] } | null) => {
        if (data?.categories) setCategories(data.categories);
      })
      .catch(() => {});
  }, [pathname, mobileOpen, categories.length]);

  const searchRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const currencyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
      if (currencyRef.current && !currencyRef.current.contains(event.target as Node)) {
        setCurrencyOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/catalog?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { products?: Product[] };
        setSearchResults((data.products ?? []).slice(0, 5));
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    setSearchOpen(false);
    setMobileOpen(false);
    if (trimmed) {
      router.push(`/products?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/products");
    }
  };

  const handleLogout = async () => {
    await signOut();
    setAccountOpen(false);
    setMobileOpen(false);
    showToast("Logged out of Cartivo (this tab only)", "info");
    router.replace("/login");
  };

  // Hide storefront navbar inside full-screen dashboards
  if (pathname.startsWith("/dashboard")) {
    return null;
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full transition-all duration-200",
        scrolled
          ? "border-b border-slate-800 bg-slate-950/95 backdrop-blur-md shadow-[0_4px_20px_rgba(2,6,23,0.35)]"
          : "border-b border-slate-800/80 bg-slate-950"
      )}
    >
      {/* Main navbar row */}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:gap-5 lg:px-8">
        <div className="flex shrink-0 items-center gap-4 xl:gap-7">
          <Logo inverted />
          <nav className="hidden items-center gap-0.5 lg:flex xl:gap-1" aria-label="Primary">
            {NAV_LINKS.map((link) => {
              const active =
                link.href !== "/#vendors" && pathname.startsWith(link.href);
              const isSellLink = link.label === "Sell on Cartivo";
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors xl:px-3",
                    active
                      ? "bg-slate-800 text-white"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  )}
                >
                  {isSellLink ? (
                    <>
                      Sell<span className="hidden xl:inline"> on Cartivo</span>
                    </>
                  ) : (
                    link.label
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Desktop Search Bar */}
        <div ref={searchRef} className="relative hidden min-w-[180px] flex-1 max-w-md md:block">
          <form onSubmit={handleSearchSubmit}>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search products..."
              aria-label="Search products"
              className="h-10 w-full rounded-full border border-slate-700/80 bg-slate-900 pr-4 pl-10 text-sm text-white placeholder:text-slate-400 transition-all focus:border-blue-500 focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </form>

          {searchOpen && (query.trim().length > 0 || searchResults.length > 0) && (
            <div className="absolute top-12 right-0 left-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
              {searchResults.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {searchResults.map((product) => (
                    <li key={product.id}>
                      <Link
                        href={`/products/${product.slug}`}
                        className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-slate-50"
                      >
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          className="h-11 w-11 shrink-0 rounded-lg bg-[#f4f4f2] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {product.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {product.vendor?.name ?? "Cartivo Seller"} · {product.category}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-slate-950">
                          {formatCurrency(product.price)}
                        </span>
                      </Link>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      onClick={handleSearchSubmit}
                      className="flex w-full items-center justify-center bg-slate-50 px-4 py-2.5 text-xs font-semibold text-blue-700 hover:bg-slate-100"
                    >
                      View all results for &ldquo;{query.trim()}&rdquo;
                    </button>
                  </li>
                </ul>
              ) : (
                <div className="px-4 py-6 text-center text-sm text-slate-500">
                  {searching
                    ? "Searching Supabase catalog..."
                    : `No products found for "${query.trim()}".`}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Currency Selector */}
          <div ref={currencyRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setCurrencyOpen((prev) => !prev)}
              aria-label="Change display currency"
              title={`Currency: ${currencyMeta.label} (${detectedSource})`}
              className="flex h-10 items-center gap-1 rounded-full border border-slate-700/80 px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
            >
              <span>{currencyMeta.symbol}</span>
              <span className="hidden xl:inline">{currencyMeta.code}</span>
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>

            {currencyOpen && (
              <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Currency ({detectedSource})
                  </span>
                  {detectedSource === "manual" && (
                    <button
                      type="button"
                      onClick={() => {
                        resetToAuto();
                        setCurrencyOpen(false);
                      }}
                      className="text-[10px] font-semibold text-blue-700 hover:underline"
                    >
                      Auto
                    </button>
                  )}
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {CURRENCY_LIST.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setCurrency(item.code);
                        setCurrencyOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors",
                        item.code === currency
                          ? "bg-slate-950 font-semibold text-white"
                          : "text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span>{item.flag}</span>
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono font-bold">{item.code}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Wishlist Button */}
          <Link
            href="/wishlist"
            aria-label={`Wishlist with ${wishlistIds.length} saved items`}
            className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-700/80 text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-rose-400"
          >
            <Heart className="h-4.5 w-4.5" />
            {wishlistIds.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-slate-950">
                {wishlistIds.length}
              </span>
            )}
          </Link>

          {/* Account Dropdown */}
          <div ref={accountRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setAccountOpen((prev) => !prev)}
              className="flex h-10 items-center gap-1.5 rounded-full border border-slate-700/80 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <User className="h-4 w-4" />
              )}
              <span className="hidden max-w-[100px] truncate lg:inline">
                {user ? user.name.split(" ")[0] : "Account"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {user ? (
                  <div className="px-3 py-2.5">
                    <p className="truncate text-sm font-bold text-slate-950">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                    <span className="mt-1.5 inline-block rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 uppercase">
                      {user.role} account
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="px-3 py-2">
                      <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Welcome to Cartivo
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 px-2 pb-2">
                      <Link
                        href="/login"
                        className="rounded-lg bg-slate-950 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Sign In
                      </Link>
                      <Link
                        href="/register"
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-xs font-semibold text-slate-900 hover:bg-slate-50"
                      >
                        Register
                      </Link>
                    </div>
                  </>
                )}
                <div className="my-1 border-t border-slate-100" />
                {user && (
                  <>
                    <Link
                      href="/profile"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-950"
                    >
                      <User className="h-4 w-4 text-blue-600" />
                      My Profile
                    </Link>
                    <Link
                      href="/orders"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-950"
                    >
                      <Package className="h-4 w-4 text-emerald-600" />
                      My Orders
                    </Link>
                  </>
                )}
                <Link
                  href="/wishlist"
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                >
                  <Heart className="h-4 w-4 text-slate-400" />
                  Wishlist ({wishlistIds.length})
                </Link>
                {user?.role === "admin" && (
                  <Link
                    href="/dashboard/admin"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <ShieldCheck className="h-4 w-4 text-indigo-600" />
                    Admin Dashboard
                  </Link>
                )}
                {(!user || user.role === "customer") && (
                  <Link
                    href="/dashboard/customer"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                  >
                    <LayoutDashboard className="h-4 w-4 text-slate-400" />
                    Customer Dashboard
                  </Link>
                )}
                {(!user || user.role === "seller") && (
                  <Link
                    href="/dashboard/seller"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                  >
                    <Store className="h-4 w-4 text-slate-400" />
                    Seller Dashboard
                  </Link>
                )}
                {user && (
                  <>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" />
                      Log Out
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Direct Log Out Button (visible when signed in) */}
          {user && (
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
              className="hidden h-10 w-10 items-center justify-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 sm:inline-flex xl:w-auto xl:px-3"
            >
              <LogOut className="h-4 w-4 xl:h-3.5 xl:w-3.5" />
              <span className="hidden xl:inline">Log Out</span>
            </button>
          )}

          {/* Cart Button */}
          <Link
            href="/cart"
            aria-label={`Shopping cart with ${itemCount} items`}
            className="relative flex h-10 items-center gap-2 rounded-full bg-white px-3.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-100"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">Cart</span>
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white">
              {itemCount}
            </span>
          </Link>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700/80 text-slate-200 hover:bg-slate-800 lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 pt-3 pb-6 shadow-lg lg:hidden">
          <form onSubmit={handleSearchSubmit} className="relative mb-4 md:hidden">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Cartivo marketplace..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-[#f7f7f5] pr-4 pl-10 text-sm text-slate-950 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </form>

          <nav className="space-y-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="block rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {categories.length > 0 && (
            <>
              <div className="my-4 border-t border-slate-100" />
              <p className="mb-2 px-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Top Categories
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {categories.slice(0, 4).map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/products?category=${cat.slug}`}
                    className="rounded-xl bg-[#f7f7f5] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/70"
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            </>
          )}

          <div className="my-4 border-t border-slate-100" />

          <div className="my-4 border-t border-slate-100" />
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-semibold text-slate-500">
              Currency ({detectedSource})
            </span>
            <select
              aria-label="Select currency"
              value={currency}
              onChange={(e) => {
                const next = CURRENCY_LIST.find((c) => c.code === e.target.value);
                if (next) setCurrency(next.code);
              }}
              className="h-9 rounded-lg border border-slate-200 bg-[#f7f7f5] px-2.5 text-xs font-semibold text-slate-900"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/wishlist"
              className="col-span-2 rounded-xl border border-slate-200 py-2.5 text-center text-xs font-semibold text-slate-800"
            >
              Saved Wishlist ({wishlistIds.length})
            </Link>
            {user ? (
              <>
                <Link
                  href="/profile"
                  className="col-span-2 rounded-xl border border-slate-200 bg-[#f7f7f5] py-2.5 text-center text-xs font-semibold text-slate-900"
                >
                  My Profile
                </Link>
                <Link
                  href="/orders"
                  className="col-span-2 rounded-xl border border-slate-200 bg-white py-2.5 text-center text-xs font-semibold text-slate-900"
                >
                  My Orders
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <LogOut className="h-4 w-4" />
                  Log Out ({user.name.split(" ")[0]})
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl bg-slate-950 py-2.5 text-center text-sm font-semibold text-white"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="rounded-xl border border-slate-200 py-2.5 text-center text-sm font-semibold text-slate-900"
                >
                  Register
                </Link>
              </>
            )}
            {user?.role === "admin" && (
              <Link
                href="/dashboard/admin"
                className="col-span-2 rounded-xl bg-indigo-50 py-2.5 text-center text-xs font-semibold text-indigo-700"
              >
                Admin Console
              </Link>
            )}
            <Link
              href="/dashboard/customer"
              className="rounded-xl bg-slate-100 py-2.5 text-center text-xs font-semibold text-slate-800"
            >
              Customer Portal
            </Link>
            <Link
              href="/dashboard/seller"
              className="rounded-xl bg-blue-50 py-2.5 text-center text-xs font-semibold text-blue-700"
            >
              Seller Portal
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
