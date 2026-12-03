import type { ProductCardData } from "@/lib/storefront/catalog";
import { ProductCard } from "./product-card";

/** Horizontal scroll on mobile, 4-up grid on desktop. */
export function ProductRail({ products: all }: { products: ProductCardData[] }) {
  // Keep full rows on the 4-column desktop grid (4 or 8 pieces).
  const products = all.length >= 8 ? all.slice(0, 8) : all.length > 4 ? all.slice(0, 4) : all;
  // Fewer than a full row: keep the cards at row width and centre them.
  const short = products.length < 4;
  return (
    <div className={short
      ? "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 no-scrollbar sm:mx-0 sm:justify-center sm:gap-4 sm:overflow-visible sm:px-0"
      : "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-4"}>
      {products.map((p, i) => (
        <div key={p.id} className={short ? "w-[68%] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)]" : "w-[68%] shrink-0 snap-start sm:w-auto"}>
          <ProductCard p={p} priority={i < 2} />
        </div>
      ))}
    </div>
  );
}

export function ProductGrid({ products, firstPriority }: { products: ProductCardData[]; firstPriority?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 lg:gap-y-12">
      {products.map((p, i) => <ProductCard key={p.id} p={p} priority={firstPriority && i < 4} />)}
    </div>
  );
}
