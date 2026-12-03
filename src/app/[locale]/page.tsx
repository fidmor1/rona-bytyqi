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
  image_path: string | null; mobile_image_path: string | null; video_path?: string | null; video_poster_path?: string | null;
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
  const heroVideo = storageUrl("site-media", hero?.video_path);
  const heroPoster = storageUrl("site-content", hero?.video_poster_path) ?? heroMobile;
  const L = (p: string) => href(p, locale);
  const catBlocks = s.category_blocks.map((slug) => categories.find((c) => c.slug === slug)).filter(Boolean) as typeof categories;
  const catCovers = await Promise.all(catBlocks.map((c) => listProducts({ category: c.slug, pageSize: 1 })));
  const featuredCollections = collections.filter((c) => c.is_featured);
  const nothing = newArrivals.total + bestSellers.total === 0 && !featured?.items.length;

  return (
    <>
      {heroVideo ? (
        /* HERO (video): full-screen portrait video on phones; video beside the headline on large screens */
        <section className="relative h-[86svh] min-h-[560px] max-h-[900px] overflow-hidden bg-champagne lg:grid lg:h-[84svh] lg:grid-cols-[minmax(0,1fr)_40%] lg:bg-ivory">
          <div className="absolute inset-0 lg:relative lg:order-2">
            {heroPoster && <Image src={heroPoster} alt="" fill priority sizes="(min-width:1024px) 40vw, 100vw" className="object-cover object-[50%_70%]" />}
            <video src={heroVideo} poster={heroPoster ?? undefined} autoPlay muted loop playsInline preload="auto" aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-[50%_70%] motion-reduce:hidden" />
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[50%] bg-gradient-to-t from-ink/85 via-ink/50 to-transparent lg:hidden" />
          <div className="relative flex h-full items-end justify-center px-5 pb-8 lg:items-center lg:px-12 lg:pb-0">
            <div className="max-w-xl text-center text-ivory animate-fade-up [text-shadow:0_1px_12px_rgb(0_0_0/.35)] lg:text-ink lg:[text-shadow:none]">
            <p className="eyebrow !text-ivory/85 lg:!text-charcoal">{tr(hero?.eyebrow, locale) || "RONA BYTYQI"}</p>
            <h1 className="display mt-3 text-[28px] sm:mt-4 sm:text-5xl lg:text-[72px] lg:font-extralight">
              {tr(hero?.headline, locale) || "Elegance Without Boundaries."}
            </h1>
            {tr(hero?.subheadline, locale) && <p className="mx-auto mt-4 hidden max-w-md text-[14px] leading-relaxed text-charcoal lg:block">{tr(hero?.subheadline, locale)}</p>}
            <Link href={L(hero?.cta_href || "/shop")} className="btn-outline mt-6 !border-ivory !text-ivory hover:!bg-ivory hover:!text-ink lg:mt-7 lg:!border-ink lg:!text-ink lg:hover:!bg-ink lg:hover:!text-ivory">{tr(hero?.cta_label, locale) || dict.common.shopNow}</Link>
            </div>
          </div>
        </section>
      ) : (
        /* HERO (image): full-width banner with a centred promo panel */
        <section className="relative h-[64svh] min-h-[440px] max-h-[700px] overflow-hidden bg-champagne">
          {heroImg ? (
            <>
              <Image src={heroMobile!} alt="" fill priority sizes="100vw" className="object-cover object-top sm:hidden" />
              <Image src={heroImg} alt="" fill priority sizes="100vw" className="hidden object-cover object-top sm:block" />
            </>
          ) : (
            <div className="silk absolute inset-0" />
          )}
          <div className="relative flex h-full items-end justify-center px-4 pb-8 sm:items-center sm:pb-0">
            <div className="max-w-xl bg-ivory/85 px-7 py-7 text-center backdrop-blur-[2px] animate-fade-up sm:px-14 sm:py-12">
            <p className="eyebrow text-charcoal">{tr(hero?.eyebrow, locale) || "RONA BYTYQI"}</p>
            <h1 className="display mt-3 text-[28px] sm:mt-4 sm:text-5xl lg:text-[56px]">
              {tr(hero?.headline, locale) || "Elegance Without Boundaries."}
            </h1>
            {tr(hero?.subheadline, locale) && <p className="mx-auto mt-4 max-w-md text-[14px] leading-relaxed text-charcoal">{tr(hero?.subheadline, locale)}</p>}
            <Link href={L(hero?.cta_href || "/shop")} className="btn-outline mt-7">{tr(hero?.cta_label, locale) || dict.common.shopNow}</Link>
            </div>
          </div>
        </section>
      )}

      {nothing && (
        <section className="container-luxe py-28 text-center">
          <p className="section-title text-charcoal">{dict.home.emptyCatalog}</p>
        </section>
      )}

      {featured && featured.items.length > 0 && (
        <section className="container-luxe pt-16 sm:pt-24">
          <SectionHeading title={dict.home.featured} lead={dict.home.featuredLead} link={{ href: L("/shop"), label: dict.common.viewAll }} />
          <ProductRail products={featured.items} />
        </section>
      )}

      {s.new_arrivals && newArrivals.items.length > 0 && (
        <section className="container-luxe pt-16 sm:pt-24">
          <SectionHeading title={dict.home.newArrivals} lead={dict.home.newArrivalsLead} link={{ href: L("/shop/new-arrivals"), label: dict.common.viewAll }} />
          <ProductRail products={newArrivals.items} />
        </section>
      )}

      {/* CATEGORY BLOCKS: Evening / Gowns / Cocktail */}
      {catBlocks.length > 0 && (
        <section className="container-luxe pt-16 sm:pt-24">
          <div className={`grid gap-3 sm:gap-4 ${catBlocks.length === 2 ? "sm:grid-cols-2" : catBlocks.length >= 3 ? "sm:grid-cols-3" : ""}`}>
            {catBlocks.map((c, i) => {
              const cover = c.image_path ? storageUrl("site-content", c.image_path) : null;
              const first = catCovers[i]?.items[0]?.images[0];
              const img = cover ?? (first ? storageUrl("product-images", first.renditions?.["1280"] ?? first.storage_path) : null);
              return (
                <Link key={c.id} href={L(`/shop/${c.slug}`)} className={`group relative block aspect-[3/4] overflow-hidden bg-champagne ${catBlocks.length === 2 ? "sm:aspect-[4/5]" : "sm:aspect-[2/3]"}`}>
                  {img ? <Image src={img} alt={tr(c.name, locale)} fill sizes="(min-width:640px) 50vw, 100vw" className="object-cover object-top transition-transform duration-[1.6s] ease-[var(--ease-luxe)] group-hover:scale-[1.04]" />
                    : <div className="silk absolute inset-0" />}
                  <div className="absolute inset-x-0 bottom-6 flex justify-center">
                    <span className="bg-ivory px-6 py-3 text-[12px] font-medium uppercase tracking-[0.14em] text-ink transition-colors group-hover:bg-ink group-hover:text-ivory">{tr(c.name, locale)}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {s.best_sellers && bestSellers.items.length > 0 && (
        <section className="container-luxe pt-16 sm:pt-24">
          <SectionHeading title={dict.home.bestSellers} lead={dict.home.bestSellersLead} link={{ href: L("/shop/best-sellers"), label: dict.common.viewAll }} />
          <ProductRail products={bestSellers.items} />
        </section>
      )}

      {/* SPLIT PROMO: image left, oversized thin heading right */}
      <section className="container-luxe pt-16 sm:pt-24">
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-0">
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-champagne lg:aspect-[5/6]">
            {catCovers[0]?.items[0]?.images[0] ? (
              <Image src={storageUrl("product-images", catCovers[0].items[0].images[0].renditions?.["1280"] ?? catCovers[0].items[0].images[0].storage_path)!} alt="" fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover object-top" />
            ) : <div className="silk absolute inset-0" />}
          </div>
          <div className="px-2 text-center lg:px-16 lg:text-left">
            <h2 className="text-[44px] font-extralight uppercase leading-[0.95] tracking-[0.02em] sm:text-[64px] xl:text-[84px]">{dict.home.craftedTitle}</h2>
            <p className="mx-auto mt-6 max-w-md text-[14px] leading-[1.8] text-stone lg:mx-0">{dict.home.craftedBody}</p>
            <Link href={L("/shop")} className="btn-outline mt-8 !h-10 !px-6">{dict.common.shopNow}</Link>
          </div>
        </div>
      </section>

      {s.collections && featuredCollections.length > 0 && (
        <section className="container-luxe pt-16 sm:pt-24">
          <SectionHeading title={dict.home.collections} />
          <div className={`grid gap-3 sm:gap-4 ${featuredCollections.length > 1 ? "sm:grid-cols-2" : ""}`}>
            {featuredCollections.slice(0, 4).map((c) => (
              <Link key={c.id} href={L(`/collections/${c.slug}`)} className={`group relative block overflow-hidden bg-champagne ${featuredCollections.length > 1 ? "aspect-[4/3]" : "aspect-[4/5] sm:aspect-[21/9]"}`}>
                {c.image_path ? <Image src={storageUrl("site-content", c.image_path)!} alt={tr(c.name, locale)} fill sizes={featuredCollections.length > 1 ? "50vw" : "100vw"} className="object-cover object-[50%_30%] transition-transform duration-[1.6s] group-hover:scale-[1.04]" /> : <div className="silk absolute inset-0" />}
                <div className="absolute inset-0 grid place-items-center text-center">
                  <div className="bg-ivory/85 px-8 py-6"><h3 className="display text-2xl sm:text-3xl">{tr(c.name, locale)}</h3><p className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-charcoal underline underline-offset-4">{dict.common.discover}</p></div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {s.special_offers && (sale.items.length > 0 || promos.length > 0) && (
        <section className="container-luxe pt-16 sm:pt-24">
          {promos[0] && (
            <Link href={promos[0].link_url ?? L("/shop/sale")} className="relative mb-12 block overflow-hidden bg-ink px-8 py-16 text-center text-ivory sm:py-24">
              {promos[0].image_path && <Image src={storageUrl("site-content", promos[0].image_path)!} alt="" fill sizes="100vw" className="object-cover opacity-60" />}
              <div className="relative">
                <h2 className="display text-4xl sm:text-6xl font-extralight">{tr(promos[0].title, locale)}</h2>
                {tr(promos[0].body, locale) && <p className="mx-auto mt-4 max-w-lg text-ivory/85">{tr(promos[0].body, locale)}</p>}
                <span className="btn-outline mt-8 !border-ivory !text-ivory">{tr(promos[0].cta_label, locale) || dict.common.shopNow}</span>
              </div>
            </Link>
          )}
          {sale.items.length > 0 && (
            <>
              <SectionHeading title={dict.home.offers} lead={dict.home.offersLead} link={{ href: L("/shop/sale"), label: dict.common.viewAll }} />
              <ProductRail products={sale.items} />
            </>
          )}
        </section>
      )}

      {s.reviews && reviews.length > 0 && (
        <section className="container-luxe pt-16 sm:pt-24">
          <SectionHeading title={dict.home.reviews} />
          <div className="grid gap-4 md:grid-cols-3">
            {reviews.slice(0, 3).map((r) => (
              <figure key={r.id} className="border border-line px-8 py-10 text-center">
                <div className="flex justify-center gap-1 text-ink">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} width={14} filled={n <= r.rating} />)}</div>
                <blockquote className="mt-5 text-[15px] leading-relaxed text-charcoal">“{r.body}”</blockquote>
                <figcaption className="mt-5 text-[11.5px] font-medium uppercase tracking-[0.14em] text-ink">{r.author_name}{r.country ? ` · ${r.country}` : ""}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {s.instagram && (settings.social.instagram_handle || settings.store.instagram) && (
        <section className="container-luxe pt-16 text-center sm:pt-24">
          <InstagramIcon className="mx-auto text-ink" width={24} height={24} />
          <h2 className="section-title mt-4">{dict.home.instagram}</h2>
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
