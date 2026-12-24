"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ProductImageUploader } from "@/components/dashboard/ProductImageUploader";
import { useCurrency } from "@/context/CurrencyContext";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

type DbProduct = Tables<"products">;
type DbCategory = Tables<"categories">;

interface SellerProductModalProps {
  open: boolean;
  sellerId: string;
  categories: DbCategory[];
  editingProduct: DbProduct | null;
  onClose: () => void;
  onSaved: (product: DbProduct, mode: "create" | "edit") => void;
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function parseImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

export function SellerProductModal({
  open,
  sellerId,
  categories,
  editingProduct,
  onClose,
  onSaved,
}: SellerProductModalProps) {
  const { meta: currencyMeta } = useCurrency();
  const isEditing = Boolean(editingProduct);

  const usdToLocalInput = (usd: number) => {
    const converted = usd * currencyMeta.rateFromUsd;
    return currencyMeta.decimals === 0
      ? String(Math.round(converted))
      : String(Math.round(converted * 100) / 100);
  };

  const localToUsd = (localAmount: number) =>
    Math.round((localAmount / currencyMeta.rateFromUsd) * 100) / 100;

  const [name, setName] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [compareAtPrice, setCompareAtPrice] = useState("");
  const [stockQuantity, setStockQuantity] = useState("10");
  const [sku, setSku] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (editingProduct) {
      setName(editingProduct.name);
      setShortDescription(editingProduct.short_description ?? "");
      setDescription(editingProduct.description ?? "");
      setCategoryId(editingProduct.category_id ?? categories[0]?.id ?? "");
      setPrice(usdToLocalInput(Number(editingProduct.price)));
      setCompareAtPrice(
        editingProduct.compare_at_price !== null
          ? usdToLocalInput(Number(editingProduct.compare_at_price))
          : ""
      );
      setStockQuantity(String(editingProduct.stock_quantity));
      setSku(editingProduct.sku ?? "");
      setImages(parseImages(editingProduct.images));
      setIsActive(editingProduct.is_active);
      setIsFeatured(editingProduct.is_featured);
    } else {
      setName("");
      setShortDescription("");
      setDescription("");
      setCategoryId(categories[0]?.id ?? "");
      setPrice("");
      setCompareAtPrice("");
      setStockQuantity("10");
      setSku("");
      setImages([]);
      setIsActive(true);
      setIsFeatured(false);
    }
  }, [open, editingProduct, categories, currencyMeta.code, currencyMeta.rateFromUsd, currencyMeta.decimals]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(price);
    const numericCompareAt = compareAtPrice.trim()
      ? Number(compareAtPrice)
      : null;
    const numericStock = Math.floor(Number(stockQuantity));

    if (!name.trim()) {
      setError("Product name is required.");
      return;
    }
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      setError("Enter a valid price (0 or higher).");
      return;
    }
    if (
      numericCompareAt !== null &&
      (Number.isNaN(numericCompareAt) || numericCompareAt < 0)
    ) {
      setError("Enter a valid compare-at price.");
      return;
    }
    if (Number.isNaN(numericStock) || numericStock < 0) {
      setError("Enter a valid stock quantity (0 or higher).");
      return;
    }

    // Store catalog prices consistently in base USD on Supabase
    const baseUsdPrice = localToUsd(numericPrice);
    const baseUsdCompareAt =
      numericCompareAt !== null ? localToUsd(numericCompareAt) : null;

    setError("");
    setSaving(true);

    try {
      const supabase = createClient();

      if (editingProduct) {
        const { data, error: updateError } = await supabase
          .from("products")
          .update({
            name: name.trim(),
            short_description: shortDescription.trim() || null,
            description: description.trim() || null,
            category_id: categoryId || null,
            price: baseUsdPrice,
            compare_at_price: baseUsdCompareAt,
            stock_quantity: numericStock,
            sku: sku.trim() || null,
            images,
            is_active: isActive,
            is_featured: isFeatured,
          })
          .eq("id", editingProduct.id)
          .eq("seller_id", sellerId)
          .select("*")
          .single();

        if (updateError) throw new Error(updateError.message);
        onSaved(data, "edit");
      } else {
        const baseSlug = slugify(name) || "product";
        const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;

        const { data, error: insertError } = await supabase
          .from("products")
          .insert({
            seller_id: sellerId,
            category_id: categoryId || null,
            name: name.trim(),
            slug: uniqueSlug,
            short_description: shortDescription.trim() || null,
            description: description.trim() || null,
            price: baseUsdPrice,
            compare_at_price: baseUsdCompareAt,
            stock_quantity: numericStock,
            sku: sku.trim() || null,
            images,
            is_active: isActive,
            is_featured: isFeatured,
          })
          .select("*")
          .single();

        if (insertError) throw new Error(insertError.message);
        onSaved(data, "create");
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save product."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              {isEditing ? "Edit Product" : "Add New Product"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEditing
                ? "Updates save directly to your Supabase catalog."
                : "Your product will be automatically linked to your seller ID."}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
        >
          <ProductImageUploader
            sellerId={sellerId}
            images={images}
            onChange={setImages}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input
                label="Product name"
                required
                placeholder="e.g. Studio Wireless Headphones"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="product-category"
                className="block text-sm font-medium text-slate-800"
              >
                Category
              </label>
              <select
                id="product-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-950 focus:border-slate-900 focus:outline-none"
              >
                <option value="">Uncategorized</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="SKU (optional)"
              placeholder="e.g. KR-HP-042"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
            />

            <Input
              label={`Price (${currencyMeta.code} ${currencyMeta.symbol})`}
              type="number"
              step={currencyMeta.decimals === 0 ? "1" : "0.01"}
              min="0"
              required
              placeholder={currencyMeta.code === "INR" ? "12500" : "149.00"}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              hint={
                currencyMeta.code !== "USD" && Number(price) > 0
                  ? `Catalog base: $${localToUsd(Number(price)).toLocaleString("en-US")} USD`
                  : undefined
              }
            />

            <Input
              label={`Compare-at price (${currencyMeta.code} ${currencyMeta.symbol}, optional)`}
              type="number"
              step={currencyMeta.decimals === 0 ? "1" : "0.01"}
              min="0"
              placeholder={currencyMeta.code === "INR" ? "16500" : "199.00"}
              value={compareAtPrice}
              onChange={(e) => setCompareAtPrice(e.target.value)}
            />

            <Input
              label="Stock quantity"
              type="number"
              min="0"
              step="1"
              required
              value={stockQuantity}
              onChange={(e) => setStockQuantity(e.target.value)}
            />
          </div>

          <Input
            label="Short description"
            placeholder="Brief one-line highlight shown on product cards"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
          />

          <div className="space-y-1.5">
            <label
              htmlFor="product-description"
              className="block text-sm font-medium text-slate-800"
            >
              Full description
            </label>
            <textarea
              id="product-description"
              rows={3}
              placeholder="Materials, sizing, features, and what's included..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div className="flex flex-wrap gap-6 rounded-xl bg-[#f7f7f5] px-4 py-3 text-sm">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded accent-slate-950"
              />
              Published (visible on storefront)
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-700"
              />
              Featured item
            </label>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving
                ? "Saving..."
                : isEditing
                ? "Save Changes"
                : "Create Product"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
