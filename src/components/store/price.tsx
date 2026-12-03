"use client";
import clsx from "clsx";
import { formatMoney, priceIn } from "@/lib/money";
import { useStore } from "./providers";

/** Converts EUR prices to the visitor's display currency (regional prices win). */
export function usePriceFormatter() {
  const { currency, rates, locale } = useStore();
  return (eurCents: number, regional?: { currency: string; price_cents: number; sale_price_cents: number | null }[] | null, useSale = false) => {
    const r = regional?.find((x) => x.currency === currency) ?? null;
    const v = priceIn(currency, eurCents, rates, r, useSale);
    return v == null ? formatMoney(eurCents, "EUR", locale) : formatMoney(v, currency, locale);
  };
}

export function Price({ priceCents, saleCents, regional, className, size = "md" }: {
  priceCents: number; saleCents?: number | null; regional?: { currency: string; price_cents: number; sale_price_cents: number | null }[] | null;
  className?: string; size?: "sm" | "md" | "lg";
}) {
  const fmt = usePriceFormatter();
  const onSale = saleCents != null && saleCents < priceCents;
  const sz = { sm: "text-[13px]", md: "text-[14px]", lg: "text-xl" }[size];
  return (
    <span className={clsx("inline-flex flex-wrap items-baseline gap-x-2 tabular-nums tracking-wide", sz, className)}>
      {onSale ? (
        <>
          <span className="text-danger">{fmt(saleCents!, regional, true)}</span>
          <s className="text-mist">{fmt(priceCents, regional)}</s>
        </>
      ) : (
        <span>{fmt(priceCents, regional)}</span>
      )}
    </span>
  );
}
