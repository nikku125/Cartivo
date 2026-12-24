import { notFound } from "next/navigation";
import { fetchProductBySlug } from "@/lib/catalog/queries";
import { ProductDetailClient } from "@/components/product/ProductDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await fetchProductBySlug(slug);
  if (!result) return { title: "Product Not Found" };
  return {
    title: result.product.name,
    description: result.product.shortDescription,
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await fetchProductBySlug(slug);
  if (!result) notFound();

  return (
    <ProductDetailClient
      product={result.product}
      vendor={result.vendor}
      relatedProducts={result.relatedProducts}
    />
  );
}
