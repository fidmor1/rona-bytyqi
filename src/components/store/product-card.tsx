"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { href, tr } from "@/lib/i18n/config";
import { productImageUrl } from "@/lib/image-url";
import type { ProductCardData } from "@/lib/storefront/catalog";
import { HeartIcon, CloseIcon } from "./icons";
import { Price } from "./price";
import { useStore, useWishlist } from "./providers";

export function ProductCard({ p, priority, sizes = "(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw" }: { p: ProductCardData; priority?: boolean; sizes?: string }) {
  const { dict, locale } = useStore();
  const wish = useWishlist();
  const [quick, setQuick] = useState(false);
  const name = tr(p.name, locale);
  const img1 = productImageUrl(p.images[0], 1280);
  const img2 = productImageUrl(p.images[1], 1280);
  const onSale = p.sale_price_cents != null && p.sale_price_cents < p.price_cents;
  const link = href(`/product/${p.slug}`, locale);
  const soldOut = !p.inStock;

  return (
    <article className="group relative">
      <div className="relative aspect-[3/4] overflow-hidden bg-champagne">
        <Link href={link} aria-label={name} className="absolute inset-0">
          {img1 ? (
            <>
              <Image src={img1} alt={tr(p.images[0]?.alt, locale) || name} fill sizes={sizes} priority={priority}
                placeholder={p.images[0]?.blur_data_url ? "blur" : "empty"} blurDataURL={p.images[0]?.blur_data_url ?? undefined}
                className={clsx("object-cover transition-all duration-[1.4s] ease-[var(--ease-luxe)] group-hover:scale-[1.03]", img2 && "group-hover:opacity-0", soldOut && "opacity-80")} />
              {img2 && <Image src={img2} alt="" fill sizes={sizes} className="object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100" />}
            </>
          ) : (
            <div className="silk flex h-full w-full items-end p-5">
              <span className="text-[13px] uppercase tracking-[0.1em] text-stone">{name}</span>
            </div>
          )}
        </Link>
        <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1.5">
          {p.is_new_arrival && <span className="badge-new">{dict.badges.new}</span>}
          {onSale && <span className="badge-sale">{dict.badges.sale}</span>}
          {p.is_bestseller && !p.is_new_arrival && <span className="badge-new">{dict.badges.bestseller}</span>}
        </div>
        <button onClick={() => wish.toggle(p.id)} aria-pressed={wish.has(p.id)}
          aria-label={wish.has(p.id) ? dict.product.wishlistRemove : dict.product.wishlistAdd}
          className="absolute left-2 top-2 grid h-9 w-9 place-items-center text-ink transition hover:scale-110">
          <HeartIcon width={17} filled={wish.has(p.id)} />
        </button>
        <button onClick={() => setQuick(true)}
          className="absolute inset-x-3 bottom-3 hidden translate-y-2 border border-ink bg-ivory py-2.5 text-[11px] font-medium uppercase tracking-[0.14em] opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100 lg:block">
          {dict.shop.quickView}
        </button>
      </div>
      <div className="px-2 pt-3.5 text-center">
        <h3 className="text-[14px] font-normal leading-snug text-ink sm:text-[15px]"><Link href={link}>{name}</Link></h3>
        <Price priceCents={p.price_cents} saleCents={p.sale_price_cents} regional={p.regional} className="mt-1 justify-center text-[14px] text-charcoal" />
        <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-mist">
          {soldOut ? dict.badges.soldOut : p.fulfilment_type === "made_to_order" ? dict.badges.madeToOrder : dict.badges.readyToShip}
        </p>
        {p.colors.length > 1 && (
          <div className="mt-2 flex justify-center gap-1.5">
            {p.colors.slice(0, 6).map((c) => (
              <span key={c.name} title={c.name} className="h-3 w-3 rounded-full border border-line" style={{ background: c.hex ?? "#e6e6e6" }} />
            ))}
          </div>
        )}
      </div>
      {quick && <QuickView p={p} onClose={() => setQuick(false)} />}
    </article>
  );
}

function QuickView({ p, onClose }: { p: ProductCardData; onClose: () => void }) {
  const { dict, locale } = useStore();
  const name = tr(p.name, locale);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" role="dialog" aria-label={name}>
      <div className="absolute inset-0 bg-ink/40 animate-[fade-in_.3s_ease]" onClick={onClose} />
      <div className="relative grid max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-ivory animate-[fade-up_.5s_ease] sm:grid-cols-2">
        <div className="relative aspect-[3/4] bg-champagne">
          {p.images[0] ? <Image src={productImageUrl(p.images[0], 1280)!} alt={name} fill sizes="400px" className="object-cover" /> : <div className="silk h-full" />}
        </div>
        <div className="flex flex-col p-8">
          <button onClick={onClose} className="self-end" aria-label={dict.common.close}><CloseIcon /></button>
          <p className="eyebrow mt-4">{p.fulfilment_type === "made_to_order" ? dict.badges.madeToOrder : dict.badges.readyToShip}</p>
          <h2 className="display mt-3 text-2xl">{name}</h2>
          <Price priceCents={p.price_cents} saleCents={p.sale_price_cents} regional={p.regional} size="lg" className="mt-4" />
          {p.sizes.length > 0 && (
            <div className="mt-6">
              <p className="eyebrow">{dict.product.size}</p>
              <div className="mt-2 flex flex-wrap gap-2">{p.sizes.map((s) => <span key={s} className="border border-line px-3 py-1.5 text-xs">{s}</span>)}</div>
            </div>
          )}
          <Link href={href(`/product/${p.slug}`, locale)} className="btn-primary mt-auto w-full">{dict.shop.viewDetails}</Link>
        </div>
      </div>
    </div>
  );
}
