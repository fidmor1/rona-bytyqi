import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tr } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getCategories, localeFromParam, type ProductQuery } from "@/lib/storefront/catalog";
import { ShopView, type ShopSearchParams } from "@/components/store/shop-view";

type Params = Promise<{ locale: string; slug: string }>;

async function resolve(locale: ReturnType<typeof localeFromParam>, slug: string): Promise<{ title: string; lead?: string; base: ProductQuery; seo?: string } | null> {
  const dict = getDictionary(locale);
  if (slug === "new-arrivals") return { title: dict.nav.newArrivals, lead: dict.home.newArrivalsLead, base: { special: "new" } };
  if (slug === "best-sellers") return { title: dict.nav.bestSellers, lead: dict.home.bestSellersLead, base: { special: "best" } };
  if (slug === "sale") return { title: dict.nav.sale, lead: dict.home.offersLead, base: { special: "sale" } };
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) return null;
  return { title: tr(cat.name, locale), lead: tr(cat.description, locale) || undefined, base: { category: cat.slug }, seo: tr(cat.seo_description, locale) };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const r = await resolve(localeFromParam(locale), slug);
  return r ? { title: r.title, description: r.seo || r.lead, alternates: { languages: { en: `/en/shop/${slug}`, sq: `/sq/shop/${slug}` } } } : {};
}

export default async function ShopSlugPage({ params, searchParams }: { params: Params; searchParams: Promise<ShopSearchParams> }) {
  const { locale: l, slug } = await params;
  const locale = localeFromParam(l);
  const r = await resolve(locale, slug);
  if (!r) notFound();
  return <ShopView locale={locale} title={r.title} lead={r.lead} base={r.base} sp={await searchParams} />;
}
