export type UserRole = "customer" | "seller" | "admin";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  productCount: number;
  image: string;
}

export interface Vendor {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  rating: number;
  reviewCount: number;
  productCount: number;
  verified: boolean;
  location: string;
  initials: string;
  accentColor: string;
  joinedYear: number;
  responseTime: string;
}

export interface ProductReview {
  id: string;
  author: string;
  rating: number;
  date: string;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  category: string;
  categorySlug: string;
  vendorId: string;
  vendor?: Vendor;
  images: string[];
  rating: number;
  reviewCount: number;
  stock: number;
  sku: string;
  featured?: boolean;
  badge?: "New" | "Best Seller" | "Sale" | "Top Rated";
  variants?: {
    label: string;
    options: string[];
  }[];
  specs: Record<string, string>;
  reviews: ProductReview[];
}

export interface CartItem {
  id: string;
  product: Product;
  quantity: number;
  selectedVariants: Record<string, string>;
}

export interface Order {
  id: string;
  date: string;
  status: "Delivered" | "Shipped" | "Processing" | "Cancelled";
  total: number;
  itemsCount: number;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  items: {
    productId: string;
    name: string;
    vendorName: string;
    quantity: number;
    price: number;
    image: string;
  }[];
}

export interface Address {
  id: string;
  label: string;
  fullName: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
  isDefault: boolean;
}

export interface RevenuePoint {
  month: string;
  revenue: number;
  orders: number;
}
