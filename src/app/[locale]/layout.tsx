import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "../globals.css";
import { isLocale, locales, tr, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { publicEnv } from "@/lib/env";
import { getBanners, getDisplayCurrencies, getPrefs, getPublishedPageSlugs, getRates, getSettings } from "@/lib/storefront/catalog";
import { StoreProviders } from "@/components/store/providers";
import { Header } from "@/components/store/header";
import { Footer } from "@/components/store/footer";
import { CartDrawer } from "@/components/store/cart-drawer";
import { CookieBanner } from "@/components/store/cookie-banner";
import { Analytics } from "@/components/store/analytics";
import { WhatsAppButton } from "@/components/store/whatsapp-button";

export const viewport: Viewport = { themeColor: "#fbf8f3", width: "device-width", initialScale: 1 };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const dict = getDictionary(isLocale(locale) ? locale : "en");
  const settings = await getSettings();
  return {
    metadataBase: new URL(publicEnv.siteUrl),
    title: { default: dict.meta.title, template: "%s · RONA BYTYQI" },
    description: dict.meta.description,
    alternates: { languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])) },
    openGraph: { siteName: "RONA BYTYQI", type: "website", locale: locale === "sq" ? "sq_AL" : "en_GB" },
    verification: settings.analytics.search_console_verification ? { google: settings.analytics.search_console_verification } : undefined,
  };
}

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale: Locale = raw;
  const [settings, rates, prefs, displayCurrencies, pages, announcements] = await Promise.all([
    getSettings(), getRates(), getPrefs(), getDisplayCurrencies(), getPublishedPageSlugs(), getBanners("announcement"),
  ]);
  const currency = displayCurrencies.includes(prefs.currency) ? prefs.currency : "EUR";
  const a = announcements[0];
  return (
    <html lang={locale}>
      <body className="flex min-h-screen flex-col">
        <StoreProviders value={{
          locale, dict: getDictionary(locale), currency, rates, displayCurrencies, country: prefs.country,
          settings: {
            whatsapp: settings.store.whatsapp ?? "", instagram: settings.store.instagram ?? "", supportEmail: settings.store.support_email ?? "",
            ga4: settings.analytics.ga4_measurement_id ?? "", pixel: settings.analytics.meta_pixel_id ?? "",
          },
        }}>
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-ivory focus:p-3">Skip to content</a>
          <Header announcement={a ? { text: tr(a.title, locale), href: a.link_url } : null} />
          <main id="main" className="flex-1">{children}</main>
          <Footer pages={pages} />
          <CartDrawer />
          <WhatsAppButton />
          <CookieBanner hasPolicy={pages.includes("cookie-policy")} />
          <Analytics />
        </StoreProviders>
      </body>
    </html>
  );
}
