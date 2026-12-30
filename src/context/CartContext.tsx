"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createClient, tabFetch } from "@/lib/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import type { Address, CartItem, Order, Product } from "@/types";
import type { Tables } from "@/types/database";

type DbProduct = Tables<"products">;
type DbCategory = Tables<"categories">;

interface PlaceOrderPayload {
  items: {
    productId: string;
    quantity: number;
    selectedVariants?: Record<string, string>;
  }[];
  shippingName: string;
  shippingEmail: string;
  shippingPhone: string;
  shippingAddress: Record<string, string>;
  promoCode?: string;
  paymentMethod?: "cod" | "upi";
  idempotencyKey?: string;
  clearCart?: boolean;
}

interface PlaceOrderResult {
  order?: Order;
  dbId?: string;
  paymentStatus?: string;
  error?: string;
}

interface CartContextValue {
  items: CartItem[];
  wishlistIds: string[];
  wishlistProducts: Product[];
  orders: Order[];
  addresses: Address[];
  loadingCart: boolean;
  itemCount: number;
  subtotal: number;
  addToCart: (
    product: Product,
    quantity?: number,
    selectedVariants?: Record<string, string>
  ) => Promise<void>;
  updateQuantity: (cartItemId: string, quantity: number) => Promise<void>;
  removeFromCart: (cartItemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  toggleWishlist: (productId: string, product?: Product) => Promise<void>;
  isWishlisted: (productId: string) => boolean;
  refreshOrders: () => Promise<void>;
  placeOrder: (payload: PlaceOrderPayload) => Promise<PlaceOrderResult>;
  addAddress: (addr: Omit<Address, "id">) => void;
  updateAddress: (id: string, addr: Omit<Address, "id">) => void;
  removeAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

const GUEST_CART_KEY = "cartivo_guest_cart_v2";
const GUEST_WISHLIST_KEY = "cartivo_guest_wishlist_v2";
const ADDRESSES_STORAGE_KEY = "cartivo_addresses_v1";

function mapDbRowToProduct(
  row: DbProduct,
  categoryMap: Map<string, DbCategory>
): Product {
  const cat = row.category_id ? categoryMap.get(row.category_id) : undefined;
  const images = Array.isArray(row.images)
    ? row.images.filter((u): u is string => typeof u === "string" && u.length > 0)
    : [];
  const rawSpecs =
    row.specs && typeof row.specs === "object" && !Array.isArray(row.specs)
      ? (row.specs as Record<string, unknown>)
      : {};
  const specs: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawSpecs)) {
    specs[k] = String(v);
  }

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    shortDescription: row.short_description ?? "",
    description: row.description ?? row.short_description ?? "",
    price: Number(row.price),
    compareAtPrice:
      row.compare_at_price !== null ? Number(row.compare_at_price) : undefined,
    category: cat?.name ?? "General",
    categorySlug: cat?.slug ?? "all",
    vendorId: row.seller_id,
    images: images.length > 0 ? images : ["/images/product-headphones.png"],
    rating: Number(row.rating ?? 0),
    reviewCount: Number(row.review_count ?? 0),
    stock: row.stock_quantity,
    sku: row.sku ?? row.slug.toUpperCase(),
    featured: row.is_featured,
    specs,
    reviews: [],
  };
}

function mapDbOrderStatus(status: string): Order["status"] {
  switch (status.toLowerCase()) {
    case "delivered":
      return "Delivered";
    case "shipped":
      return "Shipped";
    case "cancelled":
    case "refunded":
      return "Cancelled";
    default:
      return "Processing";
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<CartItem[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [cartId, setCartId] = useState<string | null>(null);
  const [loadingCart, setLoadingCart] = useState(false);

  const wishlistIds = useMemo(
    () => wishlistProducts.map((p) => p.id),
    [wishlistProducts]
  );

  // Load saved addresses from localStorage
  // Load addresses scoped strictly per authenticated user ID (prevents cross-account bleed)
  const addressStorageKey = user?.id
    ? `${ADDRESSES_STORAGE_KEY}_${user.id}`
    : `${ADDRESSES_STORAGE_KEY}_guest`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(addressStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Address[];
        setAddresses(Array.isArray(parsed) ? parsed : []);
      } else {
        setAddresses([]);
      }
    } catch {
      setAddresses([]);
    }
  }, [addressStorageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        addressStorageKey,
        JSON.stringify(addresses)
      );
    } catch {}
  }, [addressStorageKey, addresses]);

  const ensureUserCartId = useCallback(async (userId: string): Promise<string | null> => {
    const supabase = createClient();
    const { data: existing } = await supabase
      .from("carts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (existing?.id) return existing.id;

    const { data: created, error } = await supabase
      .from("carts")
      .insert({ user_id: userId })
      .select("id")
      .single();

    if (error || !created) return null;
    return created.id;
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      return;
    }
    try {
      const res = await tabFetch("/api/orders", { cache: "no-store" });
      if (res.status === 401) {
        void refreshUser();
        setOrders([]);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        orders?: Array<{
          id: string;
          order_number: string;
          created_at: string;
          status: string;
          total_amount: number;
          shipping_name: string;
          shipping_email: string;
          shipping_address: Record<string, string>;
          order_items: Array<{
            product_id: string | null;
            product_name: string;
            product_image: string | null;
            quantity: number;
            unit_price: number;
            fulfillment_status: string;
          }>;
        }>;
      };

      const mapped: Order[] = (data.orders ?? []).map((row) => {
        const addr = row.shipping_address ?? {};
        const addrText = [addr.street, addr.city, addr.state, addr.postalCode]
          .filter(Boolean)
          .join(", ");

        return {
          id: row.order_number,
          date: new Date(row.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          }),
          status: mapDbOrderStatus(
            row.order_items?.[0]?.fulfillment_status || row.status
          ),
          total: Number(row.total_amount),
          itemsCount: (row.order_items ?? []).reduce(
            (sum, i) => sum + i.quantity,
            0
          ),
          customerName: row.shipping_name,
          customerEmail: row.shipping_email,
          shippingAddress: addrText || "—",
          items: (row.order_items ?? []).map((item) => ({
            productId: item.product_id ?? item.product_name,
            name: item.product_name,
            vendorName: "Cartivo Seller",
            quantity: item.quantity,
            price: Number(item.unit_price),
            image: item.product_image ?? "/images/product-headphones.png",
          })),
        };
      });

      setOrders(mapped);
    } catch {
      // Ignore network errors
    }
  }, [user, refreshUser]);

  const loadSupabaseState = useCallback(
    async (userId: string) => {
      setLoadingCart(true);
      try {
        const supabase = createClient();
        const ensuredCartId = await ensureUserCartId(userId);
        setCartId(ensuredCartId);

        const [catsRes, cartItemsRes, wishlistRes] = await Promise.all([
          supabase.from("categories").select("*"),
          ensuredCartId
            ? supabase
                .from("cart_items")
                .select("id, product_id, quantity, selected_variants, products (*)")
                .eq("cart_id", ensuredCartId)
            : Promise.resolve({ data: [] }),
          supabase
            .from("wishlists")
            .select("product_id, products (*)")
            .eq("user_id", userId),
        ]);

        const catMap = new Map(
          (catsRes.data ?? []).map((c) => [c.id, c])
        );

        const nextCartItems: CartItem[] = [];
        for (const row of cartItemsRes.data ?? []) {
          const prodRaw = Array.isArray(row.products)
            ? row.products[0]
            : row.products;
          if (!prodRaw) continue;
          const product = mapDbRowToProduct(prodRaw as DbProduct, catMap);
          nextCartItems.push({
            id: row.id,
            product,
            quantity: row.quantity,
            selectedVariants:
              row.selected_variants &&
              typeof row.selected_variants === "object" &&
              !Array.isArray(row.selected_variants)
                ? (row.selected_variants as Record<string, string>)
                : {},
          });
        }
        setItems(nextCartItems);

        const nextWishlist: Product[] = [];
        for (const row of wishlistRes.data ?? []) {
          const prodRaw = Array.isArray(row.products)
            ? row.products[0]
            : row.products;
          if (!prodRaw) continue;
          nextWishlist.push(mapDbRowToProduct(prodRaw as DbProduct, catMap));
        }
        setWishlistProducts(nextWishlist);

        await refreshOrders();
      } catch {
        // Ignore load errors
      } finally {
        setLoadingCart(false);
      }
    },
    [ensureUserCartId, refreshOrders]
  );

  // Sync cart, wishlist, and orders whenever auth state changes
  useEffect(() => {
    if (authLoading) return;
    if (user?.id) {
      // Clear previous user's state immediately so stale data never flashes on account switch
      setCartId(null);
      setItems([]);
      setWishlistProducts([]);
      setOrders([]);
      loadSupabaseState(user.id);
    } else {
      setCartId(null);
      setOrders([]);
      try {
        const savedCart = window.localStorage.getItem(GUEST_CART_KEY);
        setItems(savedCart ? (JSON.parse(savedCart) as CartItem[]) : []);
        const savedWish = window.localStorage.getItem(GUEST_WISHLIST_KEY);
        setWishlistProducts(
          savedWish ? (JSON.parse(savedWish) as Product[]) : []
        );
      } catch {
        setItems([]);
        setWishlistProducts([]);
      }
    }
  }, [authLoading, user?.id, loadSupabaseState]);

  // Persist guest cart/wishlist only when logged out
  useEffect(() => {
    if (authLoading || user) return;
    try {
      window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    } catch {}
  }, [items, user, authLoading]);

  useEffect(() => {
    if (authLoading || user) return;
    try {
      window.localStorage.setItem(
        GUEST_WISHLIST_KEY,
        JSON.stringify(wishlistProducts)
      );
    } catch {}
  }, [wishlistProducts, user, authLoading]);

  const addToCart = useCallback(
    async (
      product: Product,
      quantity = 1,
      selectedVariants?: Record<string, string>
    ) => {
      if (product.stock <= 0) {
        showToast("This product is currently out of stock.", "info");
        return;
      }

      const resolvedVariants: Record<string, string> =
        selectedVariants ??
        Object.fromEntries(
          (product.variants ?? []).map((v) => [v.label, v.options[0]])
        );

      // Authenticated user: persist directly to Supabase `cart_items`
      if (user?.id) {
        const supabase = createClient();
        const activeCartId = cartId ?? (await ensureUserCartId(user.id));
        if (!activeCartId) {
          showToast("Could not create cart. Please try again.", "info");
          return;
        }
        if (!cartId) setCartId(activeCartId);

        const variantJson = JSON.stringify(resolvedVariants);
        const existing = items.find(
          (i) =>
            i.product.id === product.id &&
            JSON.stringify(i.selectedVariants) === variantJson
        );

        const nextQty = Math.min(
          product.stock,
          (existing?.quantity ?? 0) + quantity
        );

        if (existing) {
          const { error } = await supabase
            .from("cart_items")
            .update({ quantity: nextQty })
            .eq("id", existing.id);

          if (error) {
            showToast(error.message, "info");
            return;
          }
          setItems((prev) =>
            prev.map((i) =>
              i.id === existing.id ? { ...i, quantity: nextQty } : i
            )
          );
        } else {
          const { data, error } = await supabase
            .from("cart_items")
            .insert({
              cart_id: activeCartId,
              product_id: product.id,
              quantity: nextQty,
              selected_variants: resolvedVariants,
            })
            .select("id")
            .single();

          if (error || !data) {
            showToast(error?.message || "Could not add item to cart", "info");
            return;
          }
          setItems((prev) => [
            ...prev,
            { id: data.id, product, quantity: nextQty, selectedVariants: resolvedVariants },
          ]);
        }

        showToast(`Added ${product.name} to cart`);
        return;
      }

      // Guest fallback (localStorage)
      const localId = `${product.id}::${JSON.stringify(resolvedVariants)}`;
      setItems((prev) => {
        const existing = prev.find((i) => i.id === localId);
        if (existing) {
          return prev.map((i) =>
            i.id === localId
              ? { ...i, quantity: Math.min(product.stock, i.quantity + quantity) }
              : i
          );
        }
        return [
          ...prev,
          { id: localId, product, quantity: Math.min(product.stock, quantity), selectedVariants: resolvedVariants },
        ];
      });
      showToast(`Added ${product.name} to cart`);
    },
    [user?.id, cartId, ensureUserCartId, items, showToast]
  );

  const updateQuantity = useCallback(
    async (cartItemId: string, quantity: number) => {
      const target = items.find((i) => i.id === cartItemId);
      if (!target) return;

      if (quantity <= 0) {
        if (user?.id) {
          const supabase = createClient();
          await supabase.from("cart_items").delete().eq("id", cartItemId);
        }
        setItems((prev) => prev.filter((i) => i.id !== cartItemId));
        return;
      }

      const clamped = Math.min(target.product.stock, quantity);
      if (user?.id) {
        const supabase = createClient();
        const { error } = await supabase
          .from("cart_items")
          .update({ quantity: clamped })
          .eq("id", cartItemId);
        if (error) {
          showToast(error.message, "info");
          return;
        }
      }

      setItems((prev) =>
        prev.map((i) =>
          i.id === cartItemId ? { ...i, quantity: clamped } : i
        )
      );
    },
    [items, user?.id, showToast]
  );

  const removeFromCart = useCallback(
    async (cartItemId: string) => {
      if (user?.id) {
        const supabase = createClient();
        const { error } = await supabase
          .from("cart_items")
          .delete()
          .eq("id", cartItemId);
        if (error) {
          showToast(error.message, "info");
          return;
        }
      }
      setItems((prev) => prev.filter((i) => i.id !== cartItemId));
      showToast("Item removed from cart", "info");
    },
    [user?.id, showToast]
  );

  const clearCart = useCallback(async () => {
    if (user?.id && cartId) {
      const supabase = createClient();
      await supabase.from("cart_items").delete().eq("cart_id", cartId);
    }
    setItems([]);
  }, [user?.id, cartId]);

  const toggleWishlist = useCallback(
    async (productId: string, product?: Product) => {
      const exists = wishlistProducts.some((p) => p.id === productId);

      if (user?.id) {
        const supabase = createClient();
        if (exists) {
          const { error } = await supabase
            .from("wishlists")
            .delete()
            .eq("user_id", user.id)
            .eq("product_id", productId);
          if (error) {
            showToast(error.message, "info");
            return;
          }
          setWishlistProducts((prev) => prev.filter((p) => p.id !== productId));
          showToast("Removed from wishlist", "info");
        } else {
          const { error } = await supabase
            .from("wishlists")
            .insert({ user_id: user.id, product_id: productId });
          if (error) {
            showToast(error.message, "info");
            return;
          }
          if (product) {
            setWishlistProducts((prev) => [product, ...prev]);
          } else {
            loadSupabaseState(user.id);
          }
          showToast("Saved to wishlist");
        }
        return;
      }

      // Guest fallback
      if (exists) {
        setWishlistProducts((prev) => prev.filter((p) => p.id !== productId));
        showToast("Removed from wishlist", "info");
      } else if (product) {
        setWishlistProducts((prev) => [product, ...prev]);
        showToast("Saved to wishlist");
      } else {
        showToast("Sign in to save items to your wishlist", "info");
      }
    },
    [user?.id, wishlistProducts, showToast, loadSupabaseState]
  );

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const placeOrder = useCallback(
    async (payload: PlaceOrderPayload): Promise<PlaceOrderResult> => {
      if (!user) {
        return { error: "Please sign in to place an order." };
      }

      try {
        const res = await tabFetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = (await res.json()) as {
          error?: string;
          order?: {
            id: string;
            order_number: string;
            status: string;
            total_amount: number;
            created_at: string;
          };
        };

        if (!res.ok || !data.order) {
          return { error: data.error || "Could not place order." };
        }

        if (payload.paymentMethod !== "upi") {
          if (payload.clearCart !== false) {
            setItems([]);
          }
          await refreshOrders();
          showToast(`Order ${data.order.order_number} placed successfully!`);
        }

        return {
          dbId: data.order.id,
          paymentStatus: "pending",
          order: {
            id: data.order.order_number,
            date: new Date(data.order.created_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            }),
            status: mapDbOrderStatus(data.order.status),
            total: Number(data.order.total_amount),
            itemsCount: payload.items.reduce((sum, i) => sum + i.quantity, 0),
            customerName: payload.shippingName,
            customerEmail: payload.shippingEmail,
            shippingAddress: [
              payload.shippingAddress.street,
              payload.shippingAddress.city,
              payload.shippingAddress.state,
              payload.shippingAddress.postalCode,
            ]
              .filter(Boolean)
              .join(", "),
            items: [],
          },
        };
      } catch (err) {
        return {
          error: err instanceof Error ? err.message : "Network error placing order.",
        };
      }
    },
    [user, refreshOrders, showToast]
  );

  const addAddress = useCallback(
    (addr: Omit<Address, "id">) => {
      const newAddr: Address = { ...addr, id: `addr-${Date.now()}` };
      setAddresses((prev) => {
        const base = addr.isDefault
          ? prev.map((a) => ({ ...a, isDefault: false }))
          : prev;
        return [newAddr, ...base];
      });
      showToast(`Saved "${addr.label}" address`);
    },
    [showToast]
  );

  const updateAddress = useCallback(
    (id: string, addr: Omit<Address, "id">) => {
      setAddresses((prev) =>
        prev.map((a) =>
          a.id === id
            ? { ...addr, id, isDefault: a.isDefault || addr.isDefault }
            : addr.isDefault
            ? { ...a, isDefault: false }
            : a
        )
      );
      showToast(`Updated "${addr.label}" address`);
    },
    [showToast]
  );

  const removeAddress = useCallback(
    (id: string) => {
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      showToast("Address removed", "info");
    },
    [showToast]
  );

  const setDefaultAddress = useCallback(
    (id: string) => {
      setAddresses((prev) =>
        prev.map((a) => ({ ...a, isDefault: a.id === id }))
      );
      showToast("Default shipping address updated");
    },
    [showToast]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      wishlistIds,
      wishlistProducts,
      orders,
      addresses,
      loadingCart,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal: items.reduce(
        (sum, item) => sum + item.product.price * item.quantity,
        0
      ),
      addToCart,
      updateQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      refreshOrders,
      placeOrder,
      addAddress,
      updateAddress,
      removeAddress,
      setDefaultAddress,
    }),
    [
      items,
      wishlistIds,
      wishlistProducts,
      orders,
      addresses,
      loadingCart,
      addToCart,
      updateQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      refreshOrders,
      placeOrder,
      addAddress,
      updateAddress,
      removeAddress,
      setDefaultAddress,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
