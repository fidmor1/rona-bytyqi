import { fmt, getDictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { getCategories, getFacets, getPrefs, getRates, listProducts, type ProductQuery, type SortKey } from "@/lib/storefront/catalog";
import { convertToEur } from "@/lib/money";
import { ProductGrid } from "./product-rail";
import { ShopFilters } from "./shop-filters";
import { Pagination } from "./pagination";

export type ShopSearchParams = Record<string, string | string[] | undefined>;

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(",") : []).filter(Boolean).slice(0, 20);

export async function ShopView({ locale, title, lead, base, sp }: {
  locale: Locale; title: string; lead?: string; base: Omit<ProductQuery, "page">; sp: ShopSearchParams;
}) {
  const dict = getDictionary(locale);
  const [prefs, rates, facets, categories] = await Promise.all([getPrefs(), getRates(), getFacets(), getCategories()]);
  const rate = rates[prefs.currency] ?? 1;
  const num = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : undefined);
  const minDisplay = num(sp.min);
  const maxDisplay = num(sp.max);
  const sort = (["newest", "price_asc", "price_desc", "popular"].includes(String(sp.sort)) ? sp.sort : "newest") as SortKey;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : undefined;
  const query: ProductQuery = {
    ...base,
    q: q || base.q,
    category: base.category ?? (typeof sp.category === "string" ? sp.category : undefined),
    sizes: list(sp.size),
    colors: list(sp.color),
    availability: sp.availability === "ready_to_ship" || sp.availability === "made_to_order" ? sp.availability : undefined,
    minEur: minDisplay != null ? convertToEur(minDisplay * 100, rate) : undefined,
    maxEur: maxDisplay != null ? convertToEur(maxDisplay * 100, rate) : undefined,
    sort,
    page: num(sp.page) ?? 1,
    pageSize: 24,
  };
  if (sp.special === "sale") query.special = "sale";
  const { items, total } = await listProducts(query);

  return (
    <div className="container-luxe pb-10 pt-12 sm:pt-16">
      <header className="mb-10 text-center sm:mb-14">
        <h1 className="display text-5xl sm:text-6xl lg:text-7xl">{q ? fmt(dict.shop.searchResults, { q }) : title}</h1>
        {lead && <p className="mx-auto mt-4 max-w-xl text-[15px] text-stone">{lead}</p>}
      </header>
      <ShopFilters
        total={total}
        facets={{ sizes: facets.sizes, colors: facets.colors }}
        categories={base.category ? [] : categories.map((c) => ({ slug: c.slug, name: c.name }))}
        currency={prefs.currency}
      />
      {items.length === 0 ? (
        <p className="py-24 text-center font-serif text-2xl font-light italic text-charcoal">{dict.shop.noResults}</p>
      ) : (
        <>
          <ProductGrid products={items} firstPriority />
          <Pagination total={total} pageSize={24} page={query.page ?? 1} />
        </>
      )}
    </div>
  );
}
