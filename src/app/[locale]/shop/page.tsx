import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { localeFromParam } from "@/lib/storefront/catalog";
import { ShopView, type ShopSearchParams } from "@/components/store/shop-view";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const dict = getDictionary(localeFromParam((await params).locale));
  return { title: dict.shop.title, alternates: { languages: { en: "/en/shop", sq: "/sq/shop" } } };
}

export default async function ShopPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<ShopSearchParams> }) {
  const locale = localeFromParam((await params).locale);
  return <ShopView locale={locale} title={getDictionary(locale).shop.title} base={{}} sp={await searchParams} />;
}
