import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tr } from "@/lib/i18n/config";
import { getCollections, localeFromParam } from "@/lib/storefront/catalog";
import { ShopView, type ShopSearchParams } from "@/components/store/shop-view";

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const c = (await getCollections()).find((x) => x.slug === slug);
  return c ? { title: tr(c.name, localeFromParam(locale)) } : {};
}

export default async function CollectionPage({ params, searchParams }: { params: Params; searchParams: Promise<ShopSearchParams> }) {
  const { locale: l, slug } = await params;
  const locale = localeFromParam(l);
  const c = (await getCollections()).find((x) => x.slug === slug);
  if (!c) notFound();
  return <ShopView locale={locale} title={tr(c.name, locale)} lead={tr(c.description, locale) || undefined} base={{ collection: slug }} sp={await searchParams} />;
}
