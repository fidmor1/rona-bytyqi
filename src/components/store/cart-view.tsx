"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { href } from "@/lib/i18n/config";
import { quoteAction } from "@/app/[locale]/checkout/actions";
import { CartRow } from "./cart-drawer";
import { usePriceFormatter } from "./price";
import { lineKey, useCart, useStore } from "./providers";

export function CartView() {
  const { dict, locale, currency } = useStore();
  const cart = useCart();
  const fmt = usePriceFormatter();
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const signature = cart.lines.map((l) => `${l.variantId}x${l.quantity}`).join(",");

  // Server-side check: removes pieces that were unpublished or deactivated since they were added.
  useEffect(() => {
    if (!cart.ready || cart.lines.length === 0) return;
    let live = true;
    quoteAction({ items: cart.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, customMeasurements: l.customMeasurements ?? null })), country: null, displayCurrency: currency })
      .then((q) => { if (live && q.ok) setUnavailable(q.unavailableVariantIds); })
      .catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.ready, signature, currency]);

  if (!cart.ready) return <div className="mt-10 h-40 animate-pulse bg-porcelain" />;
  if (cart.lines.length === 0) {
    return (
      <div className="mt-10">
        <p className="font-serif text-2xl italic text-stone">{dict.cart.empty}</p>
        <Link href={href("/shop", locale)} className="btn-primary mt-8">{dict.cart.continueShopping}</Link>
      </div>
    );
  }
  const subtotal = cart.lines.reduce((s, l) => s + l.priceEurCents * l.quantity, 0);
  const blocked = cart.lines.some((l) => unavailable.includes(l.variantId));
  return (
    <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_380px]">
      <ul className="divide-y divide-line border-y border-line">
        {cart.lines.map((l) => (
          <div key={lineKey(l)}>
            <CartRow line={l} large />
            {unavailable.includes(l.variantId) && <p className="pb-4 text-sm text-danger">{dict.cart.unavailable}</p>}
          </div>
        ))}
      </ul>
      <aside className="h-fit bg-porcelain p-8 lg:sticky lg:top-28">
        <div className="flex justify-between text-sm"><span>{dict.cart.subtotal}</span><span className="tabular-nums">{fmt(subtotal)}</span></div>
        <p className="mt-3 text-xs leading-relaxed text-stone">{dict.cart.shippingAtCheckout}</p>
        <Link href={href("/checkout", locale)} aria-disabled={blocked} className={`btn-primary mt-8 w-full ${blocked ? "pointer-events-none opacity-40" : ""}`}>{dict.cart.checkout}</Link>
        <Link href={href("/shop", locale)} className="mt-4 block text-center text-[11px] uppercase tracking-[0.18em] underline underline-offset-4">{dict.cart.continueShopping}</Link>
      </aside>
    </div>
  );
}
