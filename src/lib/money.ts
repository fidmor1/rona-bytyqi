/**
 * Money helpers. All amounts are integer minor units (cents). The base
 * currency is EUR; other currencies are derived with an exchange rate
 * expressed as "1 EUR = rate units of currency" unless an explicit
 * regional price exists (regional prices are never overwritten by FX).
 */
export const BASE_CURRENCY = "EUR" as const;
export const SUPPORTED_CURRENCIES = ["EUR", "USD", "GBP", "CHF"] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];
export const CURRENCY_COOKIE = "rb_currency";
export const COUNTRY_COOKIE = "rb_country";

export function isCurrency(v: unknown): v is Currency {
  return typeof v === "string" && (SUPPORTED_CURRENCIES as readonly string[]).includes(v);
}

/** Convert EUR cents to another currency's cents (banker-safe half-up rounding). */
export function convertFromEur(eurCents: number, rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid exchange rate");
  return Math.round(eurCents * rate);
}

export function convertToEur(cents: number, rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid exchange rate");
  return Math.round(cents / rate);
}

const LOCALE_TAGS: Record<string, string> = { en: "en-GB", sq: "sq-AL" };

export function formatMoney(cents: number, currency: string, locale = "en"): string {
  return new Intl.NumberFormat(LOCALE_TAGS[locale] ?? locale, {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** Always two decimals — used on invoices and payment instructions. */
export function formatMoneyExact(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

export type Rates = Partial<Record<string, number>>;

/** Resolve the price of a product in a display currency. */
export function priceIn(
  currency: string,
  eurCents: number,
  rates: Rates,
  regional?: { price_cents: number; sale_price_cents: number | null } | null,
  useSale = false,
): number | null {
  if (currency === BASE_CURRENCY) return eurCents;
  if (regional) return useSale && regional.sale_price_cents != null ? regional.sale_price_cents : regional.price_cents;
  const rate = rates[currency];
  if (!rate) return null;
  return convertFromEur(eurCents, rate);
}
