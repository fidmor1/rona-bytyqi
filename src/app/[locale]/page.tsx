import Image from "next/image";
import Link from "next/link";
import { href, tr, type I18nText } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { storageUrl } from "@/lib/image-url";
import {
  getBanners, getCategories, getCollections, getContentBlock, getFeaturedReviews, getSettings, listProducts, localeFromParam,
} from "@/lib/storefront/catalog";
import { SectionHeading } from "@/components/store/section-heading";
import { ProductRail } from "@/components/store/product-rail";
import { NewsletterSection } from "@/components/store/home/newsletter-section";
import { StarIcon, InstagramIcon } from "@/components/store/icons";

export const revalidate = 60;

interface Hero {
  eyebrow: I18nText; headline: I18nText; subheadline: I18nText; cta_label: I18nText; cta_href: string;
  image_path: string | null; mobile_image_path: string | null;
}
interface Sections {
  new_arrivals: boolean; best_sellers: boolean; collections: boolean; category_blocks: string[];
  special_offers: boolean; instagram: boolean; reviews: boolean; newsletter: boolean;
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeFromParam((await params).locale);
  const dict = getDictionary(locale);
  const [hero, sections, featuredIds, newArrivals, bestSellers, sale, collections, categories, reviews, promos, settings] = await Promise.all([
    getContentBlock<Hero>("home.hero"),
    getContentBlock<Sections>("home.sections"),
    getContentBlock<string[]>("home.featured_product_ids"),
    listProducts({ special: "new", pageSize: 8 }),
    listProducts({ special: "best", sort: "popular", pageSize: 8 }),
    listProducts({ special: "sale", pageSize: 4 }),
    getCollections(),
    getCategories(),
    getFeaturedReviews(),
    getBanners("home_promo"),
    getSettings(),
  ]);
  const s: Sections = { new_arrivals: true, best_sellers: true, collections: true, category_blocks: [], special_offers: true, instagram: true, reviews: true, newsletter: true, ...(sections ?? {}) };
  const featured = featuredIds?.length ? await listProducts({ ids: featuredIds, pageSize: 12 }) : null;
  const heroImg = storageUrl("site-content", hero?.image_path);
  const heroMobile = storageUrl("site-content", hero?.mobile_image_path) ?? heroImg;
  const L = (p: string) => href(p, locale);
  const catBlocks = s.category_blocks.map((slug) => categories.find((c) => c.slug === slug)).filter(Boolean) as typeof categories;
  const catCovers = await Promise.all(catBlocks.map((c) => listProducts({ category: c.slug, pageSize: 1 })));
  const featuredCollections = collections.filter((c) => c.is_featured);
  const nothing = newArrivals.total + bestSellers.total === 0 && !featured?.items.length;

  return (
    <>
      {/* HERO */}
      <section className="relative h-[100svh] min-h-[620px] overflow-hidden bg-ink text-ivory">
        {heroImg ? (
          <>
            <Image src={heroMobile!} alt="" fill priority sizes="100vw" className="object-cover sm:hidden" />
            <Image src={heroImg} alt="" fill priority sizes="100vw" className="hidden object-cover sm:block" />
          </>
        ) : (
          <div className="absolute inset-0" style={{ background: "radial-gradient(90% 70% at 70% 30%, #6d5a45 0%, transparent 60%), radial-gradient(70% 60% at 15% 85%, #3c3127 0%, transparent 70%), linear-gradient(160deg,#2a241f,#14110f)" }} />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-ink/30" />
        <div className="container-luxe relative flex h-full flex-col items-center justify-end pb-[14vh] text-center">
          <p className="animate-fade-up text-[11px] uppercase tracking-[0.5em] text-ivory/80">{tr(hero?.eyebrow, locale) || "RONA BYTYQI"}</p>
          <h1 className="display mt-6 max-w-4xl text-[54px] [animation-delay:.15s] animate-fade-up sm:text-7xl lg:text-[104px]">
            {tr(hero?.headline, locale) || "Elegance Without Boundaries."}
          </h1>
          {tr(hero?.subheadline, locale) && <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-ivory/80 [animation-delay:.3s] animate-fade-up">{tr(hero?.subheadline, locale)}</p>}
          <Link href={L(hero?.cta_href || "/shop")} className="btn-light mt-10 [animation-delay:.45s] animate-fade-up">{tr(hero?.cta_label, locale) || dict.common.shopNow}</Link>
        </div>
      </section>

      {nothing && (
        <section className="container-luxe py-28 text-center">
          <p className="display text-4xl italic text-charcoal">{dict.home.emptyCatalog}</p>
        </section>
      )}

      {featured && featured.items.length > 0 && (
        <section className="container-luxe pt-24 sm:pt-32">
          <SectionHeading eyebrow={settings.store.name} title={dict.home.featured} lead={dict.home.featuredLead} link={{ href: L("/shop"), label: dict.common.viewAll }} />
          <ProductRail products={featured.items} />
        </section>
      )}

      {s.new_arrivals && newArrivals.items.length > 0 && (
        <section className="container-luxe pt-24 sm:pt-32">
          <SectionHeading eyebrow={dict.badges.new} title={dict.home.newArrivals} lead={dict.home.newArrivalsLead} link={{ href: L("/shop/new-arrivals"), label: dict.common.viewAll }} />
          <ProductRail products={newArrivals.items} />
        </section>
      )}

      {/* CATEGORY BLOCKS: Evening / Gowns / Cocktail */}
      {catBlocks.length > 0 && (
        <section className="container-luxe pt-24 sm:pt-32">
          <div className="grid gap-4 sm:grid-cols-3 sm:gap-6">
            {catBlocks.map((c, i) => {
              const cover = c.image_path ? storageUrl("site-content", c.image_path) : null;
              const first = catCovers[i]?.items[0]?.images[0];
              const img = cover ?? (first ? storageUrl("product-images", first.renditions?.["1280"] ?? first.storage_path) : null);
              return (
                <Link key={c.id} href={L(`/shop/${c.slug}`)} className="group relative block aspect-[3/4] overflow-hidden bg-champagne sm:aspect-[2/3]">
                  {img ? <Image src={img} alt={tr(c.name, locale)} fill sizes="(min-width:640px) 33vw, 100vw" className="object-cover transition-transform duration-[1.6s] ease-[var(--ease-luxe)] group-hover:scale-[1.04]" />
                    : <div className="silk absolute inset-0" />}
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/55 via-transparent to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-7 text-ivory">
                    <h3 className="display text-4xl">{tr(c.name, locale)}</h3>
                    <span className="mt-3 inline-block text-[11px] uppercase tracking-[0.24em] text-ivory/85">{dict.common.discover} →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {s.best_sellers && bestSellers.items.length > 0 && (
        <section className="container-luxe pt-24 sm:pt-32">
          <SectionHeading eyebrow={dict.badges.bestseller} title={dict.home.bestSellers} lead={dict.home.bestSellersLead} link={{ href: L("/shop/best-sellers"), label: dict.common.viewAll }} />
          <ProductRail products={bestSellers.items} />
        </section>
      )}

      {/* CRAFT STORY */}
      <section className="mt-24 bg-porcelain sm:mt-32">
        <div className="container-luxe grid items-center gap-10 py-20 lg:grid-cols-2 lg:py-28">
          <div className="silk aspect-[4/3] w-full lg:aspect-[5/4]" />
          <div className="lg:pl-12">
            <p className="eyebrow">RONA BYTYQI · Kosovo</p>
            <h2 className="display mt-5 text-5xl lg:text-6xl">{dict.home.craftedTitle}</h2>
            <p className="mt-6 max-w-md text-[15px] leading-[1.9] text-charcoal">{dict.home.craftedBody}</p>
            <Link href={L("/shop")} className="btn-outline mt-10">{dict.common.shopNow}</Link>
          </div>
        </div>
      </section>

      {s.collections && featuredCollections.length > 0 && (
        <section className="container-luxe pt-24 sm:pt-32">
          <SectionHeading title={dict.home.collections} center />
          <div className="grid gap-6 sm:grid-cols-2">
            {featuredCollections.slice(0, 4).map((c) => (
              <Link key={c.id} href={L(`/collections/${c.slug}`)} className="group relative block aspect-[4/3] overflow-hidden bg-champagne">
                {c.image_path ? <Image src={storageUrl("site-content", c.image_path)!} alt={tr(c.name, locale)} fill sizes="50vw" className="object-cover transition-transform duration-[1.6s] group-hover:scale-[1.04]" /> : <div className="silk absolute inset-0" />}
                <div className="absolute inset-0 grid place-items-center bg-ink/20 text-center text-ivory">
                  <div><h3 className="display text-5xl">{tr(c.name, locale)}</h3><p className="mt-3 text-[11px] uppercase tracking-[0.24em]">{dict.common.discover}</p></div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {s.special_offers && (sale.items.length > 0 || promos.length > 0) && (
        <section className="container-luxe pt-24 sm:pt-32">
          {promos[0] && (
            <Link href={promos[0].link_url ?? L("/shop/sale")} className="relative mb-12 block overflow-hidden bg-ink px-8 py-16 text-center text-ivory sm:py-24">
              {promos[0].image_path && <Image src={storageUrl("site-content", promos[0].image_path)!} alt="" fill sizes="100vw" className="object-cover opacity-60" />}
              <div className="relative">
                <h2 className="display text-5xl sm:text-6xl">{tr(promos[0].title, locale)}</h2>
                {tr(promos[0].body, locale) && <p className="mx-auto mt-4 max-w-lg text-ivory/85">{tr(promos[0].body, locale)}</p>}
                <span className="btn-light mt-8">{tr(promos[0].cta_label, locale) || dict.common.shopNow}</span>
              </div>
            </Link>
          )}
          {sale.items.length > 0 && (
            <>
              <SectionHeading eyebrow={dict.badges.sale} title={dict.home.offers} lead={dict.home.offersLead} link={{ href: L("/shop/sale"), label: dict.common.viewAll }} />
              <ProductRail products={sale.items} />
            </>
          )}
        </section>
      )}

      {s.reviews && reviews.length > 0 && (
        <section className="container-luxe pt-24 sm:pt-32">
          <SectionHeading title={dict.home.reviews} center />
          <div className="grid gap-10 md:grid-cols-3">
            {reviews.slice(0, 3).map((r) => (
              <figure key={r.id} className="text-center">
                <div className="flex justify-center gap-1 text-gold">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} width={14} filled={n <= r.rating} />)}</div>
                <blockquote className="mt-5 font-serif text-2xl font-light italic leading-snug">“{r.body}”</blockquote>
                <figcaption className="mt-5 text-[11px] uppercase tracking-[0.2em] text-stone">{r.author_name}{r.country ? ` · ${r.country}` : ""}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {s.instagram && (settings.social.instagram_handle || settings.store.instagram) && (
        <section className="container-luxe pt-24 text-center sm:pt-32">
          <InstagramIcon className="mx-auto text-gold" width={26} height={26} />
          <h2 className="display mt-4 text-4xl sm:text-5xl">{dict.home.instagram}</h2>
          <a href={settings.store.instagram || `https://instagram.com/${settings.social.instagram_handle.replace("@", "")}`} target="_blank" rel="noopener noreferrer"
            className="link-underline mt-4 inline-block text-[12px] uppercase tracking-[0.24em]">
            @{(settings.social.instagram_handle || settings.store.instagram.split("/").filter(Boolean).pop() || "").replace("@", "")}
          </a>
        </section>
      )}

      {s.newsletter && <NewsletterSection />}
    </>
  );
}
