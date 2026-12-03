import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { localeFromParam } from "@/lib/storefront/catalog";
import { CartView } from "@/components/store/cart-view";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dict = await getDictionary(localeFromParam((await params).locale));
  return { title: dict.cart.title, robots: { index: false } };
}

export default async function CartPage({ params }: Props) {
  const dict = await getDictionary(localeFromParam((await params).locale));
  return (
    <div className="container-luxe py-12 lg:py-20">
      <h1 className="display text-5xl lg:text-6xl">{dict.cart.title}</h1>
      <CartView />
    </div>
  );
}
