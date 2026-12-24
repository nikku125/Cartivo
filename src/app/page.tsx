import { HeroSection } from "@/components/home/HeroSection";
import { CategoryGrid } from "@/components/home/CategoryGrid";
import { FeaturedProducts } from "@/components/home/FeaturedProducts";
import { VendorStrip } from "@/components/home/VendorStrip";
import { PromoBanner } from "@/components/home/PromoBanner";
import { TrustFeatures } from "@/components/home/TrustFeatures";
import { fetchStorefrontCatalog } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { categories, products, vendors } = await fetchStorefrontCatalog();

  return (
    <>
      <HeroSection />
      <CategoryGrid categories={categories} />
      <FeaturedProducts categories={categories} products={products} />
      <VendorStrip vendors={vendors} />
      <PromoBanner />
      <TrustFeatures />
    </>
  );
}
