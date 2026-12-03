import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { countryOptions } from "@/lib/countries";
import { getPrefs, getSettings, localeFromParam } from "@/lib/storefront/catalog";
import { CheckoutForm } from "@/components/store/checkout/checkout-form";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dict = await getDictionary(localeFromParam((await params).locale));
  return { title: dict.checkout.title, robots: { index: false } };
}

export default async function CheckoutPage({ params }: Props) {
  const locale = localeFromParam((await params).locale);
  const [dict, prefs, settings] = await Promise.all([getDictionary(locale), getPrefs(), getSettings()]);
  return (
    <div className="container-luxe py-10 lg:py-16">
      <h1 className="display text-5xl">{dict.checkout.title}</h1>
      <CheckoutForm countries={countryOptions(locale)} defaultCountry={prefs.country ?? settings.checkout.default_country ?? ""} />
    </div>
  );
}
