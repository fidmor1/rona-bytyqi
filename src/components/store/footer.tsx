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
    <footer className="mt-24 bg-ink text-ivory">
      <div className="container-luxe grid gap-14 py-20 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="font-serif text-3xl tracking-[0.32em]">RONA BYTYQI</div>
          <p className="mt-6 max-w-sm font-serif text-2xl font-light italic leading-snug text-ivory/80">{dict.home.newsletterTitle}</p>
          <div className="mt-6 max-w-md"><NewsletterForm tone="dark" /></div>
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 lg:col-span-7">
          <div>
            <h3 className="eyebrow !text-ivory/50">{dict.footer.shop}</h3>
            <ul className="mt-5 space-y-3 text-[13px] text-ivory/80">
              <li><Link href={L("/shop/new-arrivals")} className="hover:text-ivory">{dict.nav.newArrivals}</Link></li>
              <li><Link href={L("/shop/evening-dresses")} className="hover:text-ivory">{dict.nav.evening}</Link></li>
              <li><Link href={L("/shop/luxury-gowns")} className="hover:text-ivory">{dict.nav.gowns}</Link></li>
              <li><Link href={L("/shop/cocktail-dresses")} className="hover:text-ivory">{dict.nav.cocktail}</Link></li>
              <li><Link href={L("/shop/sale")} className="hover:text-ivory">{dict.nav.sale}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="eyebrow !text-ivory/50">{dict.footer.help}</h3>
            <ul className="mt-5 space-y-3 text-[13px] text-ivory/80">
              <li><Link href={L("/contact")} className="hover:text-ivory">{dict.footer.contact}</Link></li>
              <li><Link href={L("/faq")} className="hover:text-ivory">{dict.footer.faq}</Link></li>
              {has("shipping-policy") && <li><Link href={L("/pages/shipping-policy")} className="hover:text-ivory">{dict.footer.shipping}</Link></li>}
              {has("returns-and-refunds") && <li><Link href={L("/pages/returns-and-refunds")} className="hover:text-ivory">{dict.footer.returns}</Link></li>}
              <li><Link href={L("/returns")} className="hover:text-ivory">{dict.footer.requestReturn}</Link></li>
              <li><Link href={L("/account")} className="hover:text-ivory">{dict.footer.trackOrder}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="eyebrow !text-ivory/50">{dict.footer.company}</h3>
            <ul className="mt-5 space-y-3 text-[13px] text-ivory/80">
              {has("about") && <li><Link href={L("/pages/about")} className="hover:text-ivory">{dict.footer.about}</Link></li>}
              {has("privacy-policy") && <li><Link href={L("/pages/privacy-policy")} className="hover:text-ivory">{dict.footer.privacy}</Link></li>}
              {has("terms-and-conditions") && <li><Link href={L("/pages/terms-and-conditions")} className="hover:text-ivory">{dict.footer.terms}</Link></li>}
              {has("cookie-policy") && <li><Link href={L("/pages/cookie-policy")} className="hover:text-ivory">{dict.footer.cookies}</Link></li>}
              <li><button onClick={reopen} className="hover:text-ivory">{dict.footer.cookieSettings}</button></li>
            </ul>
            <div className="mt-6 flex gap-4 text-ivory/80">
              {settings.instagram && <a href={settings.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="hover:text-ivory"><InstagramIcon /></a>}
              {settings.whatsapp && <a href={`https://wa.me/${settings.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="hover:text-ivory"><WhatsAppIcon /></a>}
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <div className="container-luxe flex flex-col items-center justify-between gap-4 py-6 text-[11px] uppercase tracking-[0.16em] text-ivory/50 sm:flex-row">
          <span>© {new Date().getFullYear()} RONA BYTYQI · {dict.footer.rights}</span>
          <PrefsSelector />
        </div>
      </div>
    </footer>
  );
}
