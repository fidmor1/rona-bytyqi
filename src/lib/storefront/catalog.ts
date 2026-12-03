import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { isLocale, type I18nText, type Locale } from "@/lib/i18n/config";
import { COUNTRY_COOKIE, CURRENCY_COOKIE, isCurrency, type Currency } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import type { Category, Collection, Product, ProductAvailability, ProductImage, ProductVariant, RegionalPrice } from "@/lib/types";

export { storageUrl, productImageUrl } from "@/lib/image-url";

/* ------------------------------------------------------------------ */
/* Visitor preferences & store settings                               */
/* ------------------------------------------------------------------ */

export interface Prefs {
  currency: Currency;
  country: string | null;
}

export async function getPrefs(): Promise<Prefs> {
  const c = await cookies();
  const cur = c.get(CURRENCY_COOKIE)?.value;
  const country = c.get(COUNTRY_COOKIE)?.value;
  return { currency: isCurrency(cur) ? cur : "EUR", country: country && /^[A-Z]{2}$/.test(country) ? country : null };
}

export interface StoreSettings {
  store: { name: string; tagline: I18nText; support_email: string; phone: string; whatsapp: string; instagram: string };
  currencies: { base: string; display: string[]; auto_convert: boolean };
  analytics: { ga4_measurement_id: string; meta_pixel_id: string; search_console_verification: string };
  social: { instagram_handle: string; instagram_embed_posts: string[] };
  checkout: { default_country: string; terms_required: boolean };
  legal: Record<string, string>;
}

export const getSettings = cache(async (): Promise<StoreSettings> => {
  const db = await createClient();
  const { data } = await db.from("store_settings").select("key, value");
  const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  return {
    store: { name: "RONA BYTYQI", tagline: {}, support_email: "", phone: "", whatsapp: "", instagram: "", ...(map.store ?? {}) },
    currencies: { base: "EUR", display: ["EUR"], auto_convert: true, ...(map.currencies ?? {}) },
    analytics: { ga4_measurement_id: "", meta_pixel_id: "", search_console_verification: "", ...(map.analytics ?? {}) },
    social: { instagram_handle: "", instagram_embed_posts: [], ...(map.social ?? {}) },
    checkout: { default_country: "", terms_required: true, ...(map.checkout ?? {}) },
    legal: map.legal ?? {},
  };
});

export const getRates = cache(async (): Promise<Record<string, number>> => {
  const db = await createClient();
  const { data } = await db.from("exchange_rates").select("currency, rate");
  return { EUR: 1, ...Object.fromEntries((data ?? []).map((r) => [r.currency, Number(r.rate)])) };
});

/** Display currencies actually usable (EUR + those with a known rate). */
export async function getDisplayCurrencies(): Promise<string[]> {
  const [s, rates] = await Promise.all([getSettings(), getRates()]);
  return (s.currencies.display ?? ["EUR"]).filter((c) => c === "EUR" || (s.currencies.auto_convert && rates[c]));
}

/* ------------------------------------------------------------------ */
/* Catalogue                                                           */
/* ------------------------------------------------------------------ */

export const getCategories = cache(async (): Promise<Category[]> => {
  const db = await createClient();
  const { data } = await db.from("categories").select("*").eq("is_active", true).order("sort_order");
  return (data ?? []) as Category[];
});

export const getCollections = cache(async (): Promise<Collection[]> => {
  const db = await createClient();
  const { data } = await db.from("collections").select("*").eq("is_active", true).order("sort_order");
  return (data ?? []) as Collection[];
});

export interface ProductCardData {
  id: string;
  slug: string;
  name: I18nText;
  price_cents: number;
  sale_price_cents: number | null;
  fulfilment_type: Product["fulfilment_type"];
  is_new_arrival: boolean;
  is_bestseller: boolean;
  images: Pick<ProductImage, "storage_path" | "renditions" | "alt" | "blur_data_url" | "width" | "height">[];
  colors: { name: string; hex: string | null }[];
  sizes: string[];
  regional: RegionalPrice[];
  inStock: boolean;
  lowStock: boolean;
}

const CARD_SELECT =
  "id, slug, name, price_cents, sale_price_cents, fulfilment_type, is_new_arrival, is_bestseller, created_at, units_sold, " +
  "product_images(storage_path, renditions, alt, blur_data_url, width, height, sort_order), " +
  "product_variants(size, color, color_hex, is_active, sort_order), product_prices(product_id, currency, price_cents, sale_price_cents)";

type RawCard = Omit<ProductCardData, "images" | "colors" | "sizes" | "regional" | "inStock" | "lowStock"> & {
  product_images: (ProductCardData["images"][number] & { sort_order: number })[];
  product_variants: { size: string; color: string; color_hex: string | null; is_active: boolean; sort_order: number }[];
  product_prices: RegionalPrice[];
};

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "32", "34", "36", "38", "40", "42", "44", "46", "48", "50"];
export function sortSizes(sizes: string[]) {
  return [...sizes].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a.toUpperCase());
    const ib = SIZE_ORDER.indexOf(b.toUpperCase());
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

async function toCards(rows: RawCard[]): Promise<ProductCardData[]> {
  if (rows.length === 0) return [];
  const db = await createClient();
  const { data: avail } = await db.rpc("rb_catalog_availability", { p_product_ids: rows.map((r) => r.id) });
  const byId = new Map(((avail ?? []) as { product_id: string; in_stock: boolean; low_stock: boolean }[]).map((a) => [a.product_id, a]));
  return rows.map((r) => {
    const variants = (r.product_variants ?? []).filter((v) => v.is_active).sort((a, b) => a.sort_order - b.sort_order);
    const colors = new Map<string, string | null>();
    variants.forEach((v) => colors.set(v.color, v.color_hex));
    return {
      id: r.id, slug: r.slug, name: r.name, price_cents: r.price_cents, sale_price_cents: r.sale_price_cents,
      fulfilment_type: r.fulfilment_type, is_new_arrival: r.is_new_arrival, is_bestseller: r.is_bestseller,
      images: [...(r.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
      colors: [...colors].map(([name, hex]) => ({ name, hex })),
      sizes: sortSizes([...new Set(variants.map((v) => v.size))]),
      regional: r.product_prices ?? [],
      inStock: byId.get(r.id)?.in_stock ?? false,
      lowStock: byId.get(r.id)?.low_stock ?? false,
    };
  });
}

export type SortKey = "newest" | "price_asc" | "price_desc" | "popular";

export interface ProductQuery {
  q?: string;
  category?: string;
  collection?: string;
  special?: "new" | "best" | "sale";
  sizes?: string[];
  colors?: string[];
  minEur?: number;
  maxEur?: number;
  availability?: "ready_to_ship" | "made_to_order";
  sort?: SortKey;
  page?: number;
  pageSize?: number;
  ids?: string[];
  excludeId?: string;
}

function toTsQuery(q: string): string | null {
  const words = q.toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).slice(0, 6);
  return words.length ? words.map((w) => `${w}:*`).join(" & ") : null;
}

export async function listProducts(query: ProductQuery): Promise<{ items: ProductCardData[]; total: number }> {
  const db = await createClient();
  const pageSize = query.pageSize ?? 24;
  const page = Math.max(1, query.page ?? 1);

  const needsVariantFilter = (query.sizes?.length ?? 0) > 0 || (query.colors?.length ?? 0) > 0;
  const select = needsVariantFilter
    ? CARD_SELECT + ", vf:product_variants!inner(size, color)"
    : CARD_SELECT;
  let req = db.from("products").select(select, { count: "exact" }).eq("status", "published");

  if (query.ids) req = req.in("id", query.ids.length ? query.ids : ["00000000-0000-0000-0000-000000000000"]);
  if (query.excludeId) req = req.neq("id", query.excludeId);
  if (query.category) {
    const cats = await getCategories();
    const cat = cats.find((c) => c.slug === query.category);
    if (!cat) return { items: [], total: 0 };
    const ids = [cat.id, ...cats.filter((c) => c.parent_id === cat.id).map((c) => c.id)];
    req = req.in("category_id", ids);
  }
  if (query.collection) {
    const { data: col } = await db.from("collections").select("id, product_collections(product_id)").eq("slug", query.collection).maybeSingle();
    const ids = (col?.product_collections ?? []).map((pc: { product_id: string }) => pc.product_id);
    req = req.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  if (query.special === "new") req = req.eq("is_new_arrival", true);
  if (query.special === "best") req = req.eq("is_bestseller", true);
  if (query.special === "sale") req = req.not("sale_price_cents", "is", null);
  if (query.availability) req = req.eq("fulfilment_type", query.availability);
  if (query.minEur != null) req = req.gte("effective_price_cents", query.minEur);
  if (query.maxEur != null) req = req.lte("effective_price_cents", query.maxEur);
  if (query.sizes?.length) req = req.in("vf.size", query.sizes);
  if (query.colors?.length) req = req.in("vf.color", query.colors);
  if (query.q) {
    const ts = toTsQuery(query.q);
    if (ts) req = req.textSearch("search_vector", ts, { config: "simple" });
  }

  switch (query.sort ?? "newest") {
    case "price_asc": req = req.order("effective_price_cents", { ascending: true }); break;
    case "price_desc": req = req.order("effective_price_cents", { ascending: false }); break;
    case "popular": req = req.order("units_sold", { ascending: false }).order("is_bestseller", { ascending: false }); break;
    default: req = req.order("sort_order", { ascending: true }).order("published_at", { ascending: false, nullsFirst: false });
  }
  req = req.range((page - 1) * pageSize, page * pageSize - 1);

  const { data, count, error } = await req;
  if (error) {
    console.error("[catalog.listProducts]", error.message);
    return { items: [], total: 0 };
  }
  return { items: await toCards(data as unknown as RawCard[]), total: count ?? 0 };
}

/** Facet values (sizes, colours, price range) for the filter panel. */
export const getFacets = cache(async () => {
  const db = await createClient();
  const { data } = await db.from("product_variants").select("size, color, color_hex, products!inner(status, effective_price_cents)").eq("is_active", true).eq("products.status", "published");
  const rows = (data ?? []) as unknown as { size: string; color: string; color_hex: string | null; products: { effective_price_cents: number } }[];
  const colors = new Map<string, string | null>();
  rows.forEach((r) => colors.set(r.color, r.color_hex));
  const prices = rows.map((r) => r.products.effective_price_cents);
  return {
    sizes: sortSizes([...new Set(rows.map((r) => r.size))]),
    colors: [...colors].map(([name, hex]) => ({ name, hex })).sort((a, b) => a.name.localeCompare(b.name)),
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
  };
});

export interface ProductDetail extends Product {
  images: ProductImage[];
  variants: ProductVariant[];
  regional: RegionalPrice[];
  category: Pick<Category, "id" | "slug" | "name"> | null;
  size_guide: { name: string; content: I18nText } | null;
  availability: ProductAvailability | null;
  rating: { average: number; count: number };
}

export const getProduct = cache(async (slug: string): Promise<ProductDetail | null> => {
  const db = await createClient();
  const { data } = await db.from("products")
    .select("*, product_images(*), product_variants(*), product_prices(*), categories(id, slug, name), size_guides(name, content)")
    .eq("slug", slug).eq("status", "published").maybeSingle();
  if (!data) return null;
  const [{ data: availability }, { data: ratings }] = await Promise.all([
    db.rpc("rb_product_availability", { p_product_id: data.id }),
    db.from("reviews").select("rating").eq("product_id", data.id).eq("status", "approved"),
  ]);
  const r = (ratings ?? []) as { rating: number }[];
  const { product_images, product_variants, product_prices, categories, size_guides, ...product } = data;
  return {
    ...(product as Product),
    images: [...(product_images ?? [])].sort((a: ProductImage, b: ProductImage) => a.sort_order - b.sort_order),
    variants: [...(product_variants ?? [])].filter((v: ProductVariant) => v.is_active).sort((a: ProductVariant, b: ProductVariant) => a.sort_order - b.sort_order),
    regional: product_prices ?? [],
    category: categories ?? null,
    size_guide: size_guides ?? null,
    availability: (availability as ProductAvailability) ?? null,
    rating: { average: r.length ? r.reduce((s, x) => s + x.rating, 0) / r.length : 0, count: r.length },
  };
});

export async function getReviews(productId: string, limit = 20) {
  const db = await createClient();
  const { data } = await db.from("reviews").select("id, author_name, country, rating, title, body, verified_purchase, created_at")
    .eq("product_id", productId).eq("status", "approved").order("created_at", { ascending: false }).limit(limit);
  return data ?? [];
}

export async function getFeaturedReviews(limit = 6) {
  const db = await createClient();
  const { data } = await db.from("reviews").select("id, author_name, country, rating, title, body, products(slug, name)")
    .eq("status", "approved").eq("is_featured", true).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as unknown as { id: string; author_name: string; country: string | null; rating: number; title: string | null; body: string; products: { slug: string; name: I18nText } | null }[];
}

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */

export const getContentBlock = cache(async <T = Record<string, unknown>>(key: string): Promise<T | null> => {
  const db = await createClient();
  const { data } = await db.from("content_blocks").select("value").eq("key", key).maybeSingle();
  return (data?.value as T) ?? null;
});

export interface Banner {
  id: string; placement: string; title: I18nText; body: I18nText; cta_label: I18nText; link_url: string | null; image_path: string | null;
}

export async function getBanners(placement: string): Promise<Banner[]> {
  const db = await createClient();
  const { data } = await db.from("banners").select("id, placement, title, body, cta_label, link_url, image_path").eq("placement", placement).order("sort_order");
  return (data ?? []) as Banner[];
}

export async function getPage(slug: string) {
  const db = await createClient();
  const { data } = await db.from("pages").select("slug, title, body, seo_description, updated_at, is_published").eq("slug", slug).maybeSingle();
  return data as { slug: string; title: I18nText; body: I18nText; seo_description: I18nText; updated_at: string; is_published: boolean } | null;
}

export const getPublishedPageSlugs = cache(async (): Promise<string[]> => {
  const db = await createClient();
  const { data } = await db.from("pages").select("slug").eq("is_published", true);
  return (data ?? []).map((p) => p.slug);
});

export async function getFaqs() {
  const db = await createClient();
  const { data } = await db.from("faqs").select("id, question, answer").eq("is_active", true).order("sort_order");
  return (data ?? []) as { id: string; question: I18nText; answer: I18nText }[];
}

export function localeFromParam(v: string): Locale {
  return isLocale(v) ? v : "en";
}
