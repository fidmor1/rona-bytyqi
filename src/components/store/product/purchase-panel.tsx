"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { href } from "@/lib/i18n/config";
import { fmt } from "@/lib/i18n/dictionaries";
import { track } from "../analytics";
import { CheckIcon, CloseIcon, HeartIcon, MinusIcon, PlusIcon } from "../icons";
import { Price } from "../price";
import { useCart, useStore, useWishlist, type CartLine } from "../providers";

export interface PanelVariant { id: string; size: string; color: string; colorHex: string | null; priceOverrideCents: number | null; available: number }

export interface PurchasePanelProps {
  product: {
    id: string; slug: string; name: Record<string, string | undefined>; priceCents: number; salePriceCents: number | null;
    regional: { currency: string; price_cents: number; sale_price_cents: number | null }[];
    fulfilmentType: "ready_to_ship" | "made_to_order"; allowsCustomMeasurements: boolean; image: string | null; sku: string;
  };
  variants: PanelVariant[];
  sizes: string[];
  dispatch: { from: string | null; to: string | null; mtoAvailable: boolean; productionDays: string | null };
  sizeGuideHtml: string | null;
}

const MEASURES = ["bust", "waist", "hips", "height", "hollowToHem"] as const;

export function PurchasePanel({ product, variants, sizes, dispatch, sizeGuideHtml }: PurchasePanelProps) {
  const { dict, locale } = useStore();
  const cart = useCart();
  const wish = useWishlist();
  const router = useRouter();
  const colors = useMemo(() => {
    const m = new Map<string, string | null>();
    variants.forEach((v) => m.set(v.color, v.colorHex));
    return [...m].map(([name, hex]) => ({ name, hex }));
  }, [variants]);
  const [color, setColor] = useState(colors.length === 1 ? colors[0].name : "");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState(1);
  const [guide, setGuide] = useState(false);
  const [custom, setCustom] = useState(false);
  const [measures, setMeasures] = useState<Record<string, string>>({});
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mto = product.fulfilmentType === "made_to_order";

  useEffect(() => { track("view_item", { item_id: product.sku, value: (product.salePriceCents ?? product.priceCents) / 100, currency: "EUR" }); }, [product]);

  const variant = variants.find((v) => v.color === color && v.size === size);
  const availableFor = (s: string) => {
    const v = variants.find((x) => x.size === s && (color ? x.color === color : true));
    if (!v) return 0;
    return mto ? (dispatch.mtoAvailable ? 99 : 0) : v.available;
  };
  const maxQty = mto ? 5 : Math.max(0, variant?.available ?? 0);
  const canBuy = Boolean(variant) && (mto ? dispatch.mtoAvailable : (variant!.available > 0));
  const unitEur = variant?.priceOverrideCents ?? product.salePriceCents ?? product.priceCents;
  const dateFmt = (d: string | null) => d ? new Intl.DateTimeFormat(locale === "sq" ? "sq-AL" : "en-GB", { day: "numeric", month: "long" }).format(new Date(d)) : "";
  const range = dispatch.from ? (dispatch.from === dispatch.to || !dispatch.to ? dateFmt(dispatch.from) : `${dateFmt(dispatch.from)} – ${dateFmt(dispatch.to)}`) : "";

  const add = (goCheckout: boolean) => {
    setError(null);
    if (!color && colors.length > 1) return setError(dict.product.selectColor);
    if (!variant) return setError(dict.product.selectSize);
    if (!canBuy) return;
    const cm = custom ? Object.fromEntries(Object.entries(measures).filter(([, v]) => v.trim() !== "")) : null;
    const line: CartLine = {
      variantId: variant.id, productId: product.id, slug: product.slug, name: product.name, image: product.image,
      size: variant.size, color: variant.color, priceEurCents: unitEur, compareAtEurCents: unitEur < product.priceCents ? product.priceCents : null,
      regional: product.regional, fulfilmentType: product.fulfilmentType, quantity: qty, customMeasurements: cm && Object.keys(cm).length ? cm : null,
    };
    cart.add(line);
    track("add_to_cart", { item_id: variant.id, value: (unitEur * qty) / 100, currency: "EUR" });
    if (goCheckout) router.push(href("/checkout", locale));
    else { setAdded(true); cart.setOpen(true); setTimeout(() => setAdded(false), 2500); }
  };

  return (
    <div>
      <p className={clsx(mto ? "badge-mto" : "badge-rts")}>{mto ? dict.badges.madeToOrder : dict.badges.readyToShip}</p>
      <h1 className="display mt-5 text-[44px] sm:text-5xl lg:text-[58px]">{product.name[locale] || product.name.en}</h1>
      <Price priceCents={variant?.priceOverrideCents ?? product.priceCents} saleCents={variant?.priceOverrideCents ? null : product.salePriceCents} regional={product.regional} size="lg" className="mt-4" />

      {colors.length > 0 && (
        <div className="mt-9">
          <p className="eyebrow">{dict.product.color}{color && <span className="ml-2 normal-case tracking-normal text-ink">— {color}</span>}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {colors.map((c) => (
              <button key={c.name} onClick={() => { setColor(c.name); setError(null); }} aria-pressed={color === c.name} title={c.name}
                className={clsx("h-9 w-9 rounded-full border p-[3px] transition", color === c.name ? "border-ink" : "border-transparent hover:border-line")}>
                <span className="block h-full w-full rounded-full border border-line" style={{ background: c.hex ?? "#e4d5c0" }} />
                <span className="sr-only">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8">
        <div className="flex items-center justify-between">
          <p className="eyebrow">{dict.product.size}</p>
          {sizeGuideHtml && <button onClick={() => setGuide(true)} className="text-[11px] uppercase tracking-[0.18em] underline underline-offset-4">{dict.product.sizeGuide}</button>}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
          {sizes.map((s) => {
            const a = availableFor(s);
            return (
              <button key={s} onClick={() => { setSize(s); setQty(1); setError(null); }} aria-pressed={size === s} disabled={a === 0}
                className={clsx("relative h-12 border text-sm transition-colors", size === s ? "border-ink bg-ink text-ivory" : "border-line hover:border-ink",
                  a === 0 && "cursor-not-allowed text-mist line-through decoration-mist hover:border-line")}>
                {s}
              </button>
            );
          })}
        </div>
        <p className="mt-3 min-h-5 text-[13px]">
          {variant && !mto && (variant.available === 0 ? <span className="text-danger">{dict.product.outOfStock}</span>
            : variant.available <= 3 ? <span className="text-gold-deep">{fmt(dict.product.lowStock, { n: variant.available })}</span>
            : <span className="text-success">{dict.product.inStock}</span>)}
        </p>
      </div>

      {mto && product.allowsCustomMeasurements && (
        <div className="mt-4 border-t border-line pt-5">
          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} className="h-4 w-4 accent-ink" />
            {dict.product.customMeasurements}
          </label>
          {custom && (
            <div className="mt-4">
              <p className="text-xs text-stone">{dict.product.customMeasurementsHint}</p>
              <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2">
                {MEASURES.map((m) => (
                  <label key={m} className="block">
                    <span className="label">{dict.product[m]}</span>
                    <input inputMode="decimal" maxLength={6} value={measures[m] ?? ""} onChange={(e) => setMeasures({ ...measures, [m]: e.target.value.replace(/[^0-9.,]/g, "") })} className="field" placeholder="cm" />
                  </label>
                ))}
                <label className="col-span-2 block">
                  <span className="label">{dict.product.notes}</span>
                  <input maxLength={80} value={measures.notes ?? ""} onChange={(e) => setMeasures({ ...measures, notes: e.target.value })} className="field" />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex items-center gap-4">
        <div className="flex h-12 items-center border border-line">
          <button className="grid h-full w-11 place-items-center disabled:opacity-30" disabled={qty <= 1} onClick={() => setQty(qty - 1)} aria-label="−"><MinusIcon width={14} /></button>
          <span className="w-8 text-center tabular-nums" aria-label={dict.product.quantity}>{qty}</span>
          <button className="grid h-full w-11 place-items-center disabled:opacity-30" disabled={!variant || qty >= maxQty} onClick={() => setQty(qty + 1)} aria-label="+"><PlusIcon width={14} /></button>
        </div>
        <button onClick={() => wish.toggle(product.id)} aria-pressed={wish.has(product.id)} className="grid h-12 w-12 place-items-center border border-line hover:border-ink"
          aria-label={wish.has(product.id) ? dict.product.wishlistRemove : dict.product.wishlistAdd}>
          <HeartIcon filled={wish.has(product.id)} />
        </button>
      </div>

      {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
      <div className="mt-5 grid gap-3">
        <button onClick={() => add(false)} disabled={Boolean(variant) && !canBuy} className="btn-primary h-14 w-full">
          {added ? <><CheckIcon width={16} /> {dict.product.added}</> : dict.product.addToBag}
        </button>
        <button onClick={() => add(true)} disabled={Boolean(variant) && !canBuy} className="btn-outline h-14 w-full">{dict.product.buyNow}</button>
      </div>

      <div className="mt-7 border-l-2 border-gold bg-porcelain px-5 py-4 text-[13px] leading-relaxed text-charcoal">
        {mto
          ? (dispatch.mtoAvailable && range
            ? fmt(dict.product.madeToOrderNote, { days: dispatch.productionDays ?? "", range })
            : dict.product.mtoFullyBooked)
          : range ? fmt(dict.product.readyToShipNote, { range }) : dict.product.dispatchFrom}
      </div>

      {guide && sizeGuideHtml && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-4" role="dialog" aria-label={dict.product.sizeGuide}>
          <div className="absolute inset-0 bg-ink/40" onClick={() => setGuide(false)} />
          <div className="relative max-h-[85vh] w-full max-w-2xl overflow-y-auto bg-ivory p-8">
            <button onClick={() => setGuide(false)} className="absolute right-5 top-5" aria-label={dict.common.close}><CloseIcon /></button>
            <h2 className="display mb-6 text-4xl">{dict.product.sizeGuide}</h2>
            <div className="prose-luxe" dangerouslySetInnerHTML={{ __html: sizeGuideHtml }} />
          </div>
        </div>
      )}
    </div>
  );
}
