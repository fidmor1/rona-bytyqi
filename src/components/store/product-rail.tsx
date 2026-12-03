import type { ProductCardData } from "@/lib/storefront/catalog";
import { ProductCard } from "./product-card";

/** Horizontal scroll on mobile, 4-up grid on desktop. */
export function ProductRail({ products: all }: { products: ProductCardData[] }) {
  // Keep full rows on the 4-column desktop grid (4 or 8 pieces).
  const products = all.length >= 8 ? all.slice(0, 8) : all.length > 4 ? all.slice(0, 4) : all;
  return (
    <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-6 sm:overflow-visible sm:px-0 lg:grid-cols-4">
      {products.map((p, i) => (
        <div key={p.id} className="w-[68%] shrink-0 snap-start sm:w-auto">
          <ProductCard p={p} priority={i < 2} />
        </div>
      ))}
    </div>
  );
}

export function ProductGrid({ products, firstPriority }: { products: ProductCardData[]; firstPriority?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-10 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 lg:gap-y-14">
      {products.map((p, i) => <ProductCard key={p.id} p={p} priority={firstPriority && i < 4} />)}
    </div>
  );
}
