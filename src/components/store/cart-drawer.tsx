"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { href, tr } from "@/lib/i18n/config";
import { CloseIcon, MinusIcon, PlusIcon } from "./icons";
import { lineKey, useCart, useStore, type CartLine } from "./providers";
import { usePriceFormatter } from "./price";

export function CartDrawer() {
  const { dict, locale } = useStore();
  const cart = useCart();
  const path = usePathname();
  const fmt = usePriceFormatter();
  useEffect(() => { cart.setOpen(false); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cart.setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cart]);
  const subtotal = cart.lines.reduce((s, l) => s + l.priceEurCents * l.quantity, 0);

  return (
    <div className={clsx("fixed inset-0 z-[55]", cart.open ? "pointer-events-auto" : "pointer-events-none")} aria-hidden={!cart.open}>
      <div className={clsx("absolute inset-0 bg-ink/30 transition-opacity duration-500", cart.open ? "opacity-100" : "opacity-0")} onClick={() => cart.setOpen(false)} />
      <aside role="dialog" aria-label={dict.cart.title}
        className={clsx("absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-ivory transition-transform duration-500 ease-[var(--ease-luxe)]", cart.open ? "translate-x-0" : "translate-x-full")}>
        <div className="flex h-16 items-center justify-between border-b border-line px-6">
          <h2 className="font-serif text-2xl">{dict.cart.title} <span className="text-base text-stone">({cart.count})</span></h2>
          <button onClick={() => cart.setOpen(false)} aria-label={dict.common.close}><CloseIcon /></button>
        </div>
        {cart.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
            <p className="font-serif text-2xl font-light italic text-charcoal">{dict.cart.empty}</p>
            <Link href={href("/shop", locale)} className="btn-outline">{dict.cart.continueShopping}</Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-line overflow-y-auto px-6">
              {cart.lines.map((l) => <CartRow key={lineKey(l)} line={l} />)}
            </ul>
            <div className="border-t border-line px-6 py-6">
              <div className="flex items-baseline justify-between">
                <span className="eyebrow">{dict.cart.subtotal}</span>
                <span className="font-serif text-2xl">{fmt(subtotal)}</span>
              </div>
              <p className="mt-2 text-xs text-stone">{dict.cart.shippingAtCheckout}</p>
              <Link href={href("/checkout", locale)} className="btn-primary mt-5 w-full">{dict.cart.checkout}</Link>
              <Link href={href("/cart", locale)} className="mt-3 block text-center text-[11px] uppercase tracking-[0.2em] text-stone hover:text-ink">{dict.cart.title}</Link>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

export function CartRow({ line, large }: { line: CartLine; large?: boolean }) {
  const { dict, locale } = useStore();
  const cart = useCart();
  const fmt = usePriceFormatter();
  const key = lineKey(line);
  return (
    <li className="flex gap-4 py-5">
      <Link href={href(`/product/${line.slug}`, locale)} className={clsx("relative shrink-0 overflow-hidden bg-champagne", large ? "h-40 w-28" : "h-32 w-24")}>
        {line.image ? <Image src={line.image} alt={tr(line.name, locale)} fill sizes="120px" className="object-cover" /> : <div className="silk h-full w-full" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex justify-between gap-3">
          <Link href={href(`/product/${line.slug}`, locale)} className="font-serif text-lg leading-tight">{tr(line.name, locale)}</Link>
          <span className="whitespace-nowrap text-sm tabular-nums">{fmt(line.priceEurCents * line.quantity, line.regional, line.compareAtEurCents != null)}</span>
        </div>
        <p className="mt-1 text-xs text-stone">{dict.product.size} {line.size} · {line.color}</p>
        <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-gold-deep">{line.fulfilmentType === "made_to_order" ? dict.badges.madeToOrder : dict.badges.readyToShip}</p>
        {line.customMeasurements && Object.keys(line.customMeasurements).length > 0 && (
          <p className="mt-1 text-xs text-stone">{dict.order.measurements}: {Object.entries(line.customMeasurements).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
        )}
        <div className="mt-auto flex items-center justify-between pt-3">
          <div className="flex items-center border border-line">
            <button className="grid h-8 w-8 place-items-center disabled:opacity-30" disabled={line.quantity <= 1} onClick={() => cart.setQuantity(key, line.quantity - 1)} aria-label="−"><MinusIcon width={14} /></button>
            <span className="w-7 text-center text-sm tabular-nums">{line.quantity}</span>
            <button className="grid h-8 w-8 place-items-center" onClick={() => cart.setQuantity(key, line.quantity + 1)} aria-label="+"><PlusIcon width={14} /></button>
          </div>
          <button onClick={() => cart.remove(key)} className="text-[11px] uppercase tracking-[0.16em] text-stone underline-offset-4 hover:text-ink hover:underline">{dict.common.remove}</button>
        </div>
      </div>
    </li>
  );
}
