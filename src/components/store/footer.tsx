"use client";
import Link from "next/link";
import { href } from "@/lib/i18n/config";
import { NewsletterForm } from "./newsletter-form";
import { InstagramIcon, WhatsAppIcon } from "./icons";
import { PrefsSelector } from "./header";
import { useConsent, useStore } from "./providers";

export function Footer({ pages }: { pages: string[] }) {
  const { dict, locale, settings } = useStore();
  const { reopen } = useConsent();
  const has = (slug: string) => pages.includes(slug);
  const L = (p: string) => href(p, locale);
  return (
    <footer className="border-t border-line bg-ivory text-ink">
      <div className="container-luxe py-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-12 lg:grid-cols-4">
          <div>
            <h3 className="footer-h">{dict.footer.shop}</h3>
            <ul className="mt-6 space-y-3 text-[14px] text-charcoal">
              <li><Link href={L("/shop/new-arrivals")} className="hover:text-ink">{dict.nav.newArrivals}</Link></li>
              <li><Link href={L("/shop/evening-dresses")} className="hover:text-ink">{dict.nav.evening}</Link></li>
              <li><Link href={L("/shop/luxury-gowns")} className="hover:text-ink">{dict.nav.gowns}</Link></li>
              <li><Link href={L("/shop/cocktail-dresses")} className="hover:text-ink">{dict.nav.cocktail}</Link></li>
              <li><Link href={L("/shop/sale")} className="hover:text-ink">{dict.nav.sale}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="footer-h">{dict.footer.help}</h3>
            <ul className="mt-6 space-y-3 text-[14px] text-charcoal">
              <li><Link href={L("/contact")} className="hover:text-ink">{dict.footer.contact}</Link></li>
              <li><Link href={L("/faq")} className="hover:text-ink">{dict.footer.faq}</Link></li>
              {has("shipping-policy") && <li><Link href={L("/pages/shipping-policy")} className="hover:text-ink">{dict.footer.shipping}</Link></li>}
              {has("returns-and-refunds") && <li><Link href={L("/pages/returns-and-refunds")} className="hover:text-ink">{dict.footer.returns}</Link></li>}
              <li><Link href={L("/returns")} className="hover:text-ink">{dict.footer.requestReturn}</Link></li>
              <li><Link href={L("/account")} className="hover:text-ink">{dict.footer.trackOrder}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="footer-h">{dict.footer.company}</h3>
            <ul className="mt-6 space-y-3 text-[14px] text-charcoal">
              {has("about") && <li><Link href={L("/pages/about")} className="hover:text-ink">{dict.footer.about}</Link></li>}
              {has("privacy-policy") && <li><Link href={L("/pages/privacy-policy")} className="hover:text-ink">{dict.footer.privacy}</Link></li>}
              {has("terms-and-conditions") && <li><Link href={L("/pages/terms-and-conditions")} className="hover:text-ink">{dict.footer.terms}</Link></li>}
              {has("cookie-policy") && <li><Link href={L("/pages/cookie-policy")} className="hover:text-ink">{dict.footer.cookies}</Link></li>}
              <li><button onClick={reopen} className="hover:text-ink">{dict.footer.cookieSettings}</button></li>
            </ul>
            <div className="mt-6 flex gap-4 text-ink">
              {settings.instagram && <a href={settings.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="hover:text-ink"><InstagramIcon /></a>}
              {settings.whatsapp && <a href={`https://wa.me/${settings.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="hover:text-ink"><WhatsAppIcon /></a>}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1">
            <h3 className="footer-h">{dict.footer.newsletter}</h3>
            <div className="mt-6"><NewsletterForm /></div>
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="container-luxe flex flex-col items-center justify-between gap-4 py-6 text-[12px] text-stone sm:flex-row">
          <span>© {new Date().getFullYear()} RONA BYTYQI · {dict.footer.rights}</span>
          <PrefsSelector />
        </div>
      </div>
    </footer>
  );
}
