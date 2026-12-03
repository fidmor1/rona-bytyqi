import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, fmt } from "@/lib/i18n/dictionaries";
import { href, tr } from "@/lib/i18n/config";
import { renderMarkdown } from "@/lib/email/markdown";
import { publicEnv } from "@/lib/env";
import { getProduct, getReviews, getSettings, listProducts, localeFromParam, productImageUrl, sortSizes } from "@/lib/storefront/catalog";
import { Gallery, type GalleryImage } from "@/components/store/product/gallery";
import { PurchasePanel } from "@/components/store/product/purchase-panel";
import { ReviewForm } from "@/components/store/product/review-form";
import { ProductRail } from "@/components/store/product-rail";
import { SectionHeading } from "@/components/store/section-heading";
import { StarIcon } from "@/components/store/icons";

export const revalidate = 60;

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: l, slug } = await params;
  const locale = localeFromParam(l);
  const p = await getProduct(slug);
  if (!p) return {};
  const title = tr(p.name, locale);
  const description = tr(p.description, locale).replace(/[#*_>\[\]()`]/g, "").slice(0, 160);
  const image = productImageUrl(p.images[0], 1280);
  return {
    title, description,
    alternates: { canonical: href(`/product/${slug}`, locale), languages: { en: href(`/product/${slug}`, "en"), sq: href(`/product/${slug}`, "sq") } },
    openGraph: { title, description, images: image ? [image] : [], type: "website" },
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale: l, slug } = await params;
  const locale = localeFromParam(l);
  const [product, dict, settings] = await Promise.all([getProduct(slug), getDictionary(locale), getSettings()]);
  if (!product) notFound();
  const [reviews, related] = await Promise.all([
    getReviews(product.id, 12),
    listProducts({ category: product.category?.slug, excludeId: product.id, pageSize: 8, sort: "popular" }),
  ]);

  const name = tr(product.name, locale);
  const images: GalleryImage[] = product.images.map((img) => ({
    src: productImageUrl(img, 1280)!, large: productImageUrl(img, 2400)!, alt: tr(img.alt, locale) || name, blur: img.blur_data_url ?? undefined,
  })).filter((i) => i.src);
  const av = product.availability;
  const availByVariant = new Map((av?.variants ?? []).map((v) => [v.variant_id, v.available]));
  const variants = product.variants.map((v) => ({
    id: v.id, size: v.size, color: v.color, colorHex: v.color_hex, priceOverrideCents: v.price_override_cents, available: availByVariant.get(v.id) ?? 0,
  }));
  const sizes = sortSizes([...new Set(product.variants.map((v) => v.size))]);
  const pd = av?.production_days_min != null ? (av.production_days_max && av.production_days_max !== av.production_days_min ? `${av.production_days_min}–${av.production_days_max}` : String(av.production_days_min)) : null;

  const sections = [
    { title: dict.product.description, body: tr(product.description, locale) },
    { title: dict.product.fabric, body: [tr(product.fabric, locale), tr(product.material, locale)].filter(Boolean).join("\n\n") },
    { title: dict.product.measurements, body: tr(product.measurements, locale) },
    { title: dict.product.care, body: tr(product.care, locale) },
    { title: dict.product.shipping, body: `${dict.product.shippingNote}\n\n[${dict.product.returnsNote}](${href("/pages/returns", locale)})` },
  ].filter((s) => s.body.trim());

  const site = publicEnv.siteUrl.replace(/\/$/, "");
  const minAvail = variants.some((v) => v.available > 0) || (product.fulfilment_type === "made_to_order" && av?.mto_available);
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Product", name, sku: product.sku,
    description: tr(product.description, locale).slice(0, 5000),
    image: product.images.map((i) => productImageUrl(i, 1280)).filter(Boolean),
    brand: { "@type": "Brand", name: settings.store.name },
    category: product.category ? tr(product.category.name, locale) : undefined,
    offers: {
      "@type": "Offer", url: `${site}${href(`/product/${slug}`, locale)}`, priceCurrency: "EUR",
      price: ((product.sale_price_cents ?? product.price_cents) / 100).toFixed(2),
      availability: minAvail ? (product.fulfilment_type === "made_to_order" ? "https://schema.org/PreOrder" : "https://schema.org/InStock") : "https://schema.org/OutOfStock",
    },
    ...(product.rating.count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating.average.toFixed(1), reviewCount: product.rating.count } } : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="container-luxe pt-6 lg:pt-10">
        <nav className="mb-6 text-[11px] uppercase tracking-[0.18em] text-stone" aria-label="Breadcrumb">
          <Link href={href("/", locale)} className="hover:text-ink">{dict.nav.home}</Link>
          <span className="mx-2">/</span>
          {product.category && <><Link href={href(`/shop/${product.category.slug}`, locale)} className="hover:text-ink">{tr(product.category.name, locale)}</Link><span className="mx-2">/</span></>}
          <span className="text-ink">{name}</span>
        </nav>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16">
          <Gallery images={images} name={name} />
          <div className="lg:sticky lg:top-28 lg:self-start">
            <PurchasePanel
              product={{
                id: product.id, slug: product.slug, name: product.name, priceCents: product.price_cents, salePriceCents: product.sale_price_cents,
                regional: product.regional, fulfilmentType: product.fulfilment_type, allowsCustomMeasurements: product.allows_custom_measurements,
                image: productImageUrl(product.images[0], 480), sku: product.sku,
              }}
              variants={variants} sizes={sizes}
              dispatch={{ from: av?.dispatch_from ?? null, to: av?.dispatch_to ?? null, mtoAvailable: Boolean(av?.mto_available), productionDays: pd }}
              sizeGuideHtml={product.size_guide ? renderMarkdown(tr(product.size_guide.content, locale)) : null}
            />
            <div className="mt-10 border-t border-line">
              {sections.map((s, i) => (
                <details key={s.title} open={i === 0} className="group border-b border-line">
                  <summary className="flex cursor-pointer list-none items-center justify-between py-5 text-[12px] uppercase tracking-[0.2em]">
                    {s.title}<span className="text-lg transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <div className="prose-luxe pb-6 text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.body) }} />
                </details>
              ))}
            </div>
            <p className="mt-5 text-[11px] uppercase tracking-[0.18em] text-mist">{dict.product.sku} {product.sku}</p>
          </div>
        </div>
      </div>

      <section className="container-luxe mt-24 lg:mt-32" id="reviews">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
          <div>
            <p className="eyebrow">{dict.product.reviews}</p>
            {product.rating.count > 0 ? (
              <div className="mt-3 flex items-center gap-4">
                <span className="display text-5xl">{product.rating.average.toFixed(1)}</span>
                <span className="flex text-gold">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} filled={n <= Math.round(product.rating.average)} width={16} />)}</span>
                <span className="text-sm text-stone">{fmt(dict.reviews.basedOn, { n: product.rating.count })}</span>
              </div>
            ) : <p className="mt-3 font-serif text-2xl italic text-stone">{dict.product.noReviews}</p>}
          </div>
        </div>
        {reviews.length > 0 && (
          <div className="grid gap-x-12 gap-y-10 py-10 md:grid-cols-2">
            {reviews.map((r) => (
              <article key={r.id}>
                <span className="flex text-gold">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} filled={n <= r.rating} width={13} />)}</span>
                {r.title && <h3 className="mt-3 font-serif text-2xl">{r.title}</h3>}
                <p className="mt-2 text-[15px] leading-relaxed text-charcoal">{r.body}</p>
                <p className="mt-3 text-[11px] uppercase tracking-[0.18em] text-stone">
                  {r.author_name}{r.country ? ` · ${r.country}` : ""}{r.verified_purchase ? ` · ${dict.reviews.verified}` : ""}
                </p>
              </article>
            ))}
          </div>
        )}
        <div className="py-8"><ReviewForm productId={product.id} /></div>
      </section>

      {related.items.length > 0 && (
        <section className="mt-20 pb-8 lg:mt-28">
          <div className="container-luxe"><SectionHeading title={dict.product.related} /></div>
          <div className="container-luxe"><ProductRail products={related.items} /></div>
        </section>
      )}
    </>
  );
}
