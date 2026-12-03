import type { I18nText } from "@/lib/i18n/config";
import { convertFromEur } from "@/lib/money";
import { evaluateDiscount, type DiscountEvaluation } from "@/lib/pricing/discount";
import { findZone, shippingOptions, totalWeight, type ShippingOption } from "@/lib/shipping/engine";
import { computeTax, type TaxResult } from "@/lib/tax/engine";
import type {
  DiscountCode, FulfilmentType, Product, ProductVariant, RegionalPrice, ShippingMethod, ShippingZone, TaxRule,
} from "@/lib/types";

/**
 * Checkout quote (pure). Computes every amount the customer sees before
 * paying, first in EUR and then in the currency actually charged. The
 * server re-computes this on submission; prices are re-validated in the
 * database (rb_place_order) so a stale browser can never set a price.
 */

export interface QuoteLineInput {
  product: Pick<Product, "id" | "name" | "sku" | "category_id" | "fulfilment_type" | "price_cents" | "sale_price_cents" | "weight_grams" | "status" | "allows_custom_measurements">;
  variant: Pick<ProductVariant, "id" | "sku" | "size" | "color" | "price_override_cents" | "is_active">;
  quantity: number;
  regional?: RegionalPrice | null;
  customMeasurements?: Record<string, string> | null;
}

export interface QuoteInput {
  lines: QuoteLineInput[];
  country: string | null;
  shippingMethodId?: string | null;
  discount?: DiscountCode | null;
  discountCodeEntered?: string | null;
  zones: ShippingZone[];
  methods: ShippingMethod[];
  taxRules: TaxRule[];
  countryRates: Record<string, number>;
  /** Currency the payment provider will charge (normally EUR). */
  chargeCurrency: string;
  /** Currency the customer selected for display. */
  displayCurrency: string;
  /** 1 EUR = rate units. Must contain chargeCurrency and displayCurrency (EUR = 1). */
  rates: Record<string, number>;
}

export interface QuoteLine {
  productId: string;
  variantId: string;
  name: I18nText;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  fulfilmentType: FulfilmentType;
  unitPriceEurCents: number;
  compareAtEurCents: number | null;
  unitPriceCents: number; // charge currency
  lineTotalCents: number; // charge currency
  lineTotalEurCents: number;
  customMeasurements: Record<string, string> | null;
}

export interface Quote {
  lines: QuoteLine[];
  chargeCurrency: string;
  displayCurrency: string;
  fxRate: number; // EUR -> charge currency
  displayRate: number | null; // EUR -> display currency
  zoneCode: string | null;
  shippingOptions: ShippingOption[];
  selectedShipping: ShippingOption | null;
  discount: DiscountEvaluation | null;
  tax: TaxResult | null;
  eur: { subtotal: number; discount: number; shipping: number; tax: number; duties: number; total: number };
  charge: { subtotal: number; discount: number; shipping: number; tax: number; duties: number; total: number };
  /** Approximate total in the display currency (informational). */
  displayTotal: number | null;
  issues: QuoteIssue[];
}

export type QuoteIssue =
  | { code: "product_unavailable"; sku: string }
  | { code: "no_shipping_to_country"; country: string }
  | { code: "choose_shipping" }
  | { code: "tax_not_configured"; country: string }
  | { code: "missing_exchange_rate"; currency: string }
  | { code: "custom_measurements_not_allowed"; sku: string };

export function unitPriceEur(line: QuoteLineInput): number {
  return line.variant.price_override_cents ?? line.product.sale_price_cents ?? line.product.price_cents;
}

export function computeQuote(input: QuoteInput): Quote {
  const issues: QuoteIssue[] = [];
  const rateOf = (c: string): number | null => (c === "EUR" ? 1 : input.rates[c] ?? null);
  const fxRate = rateOf(input.chargeCurrency);
  if (fxRate == null) issues.push({ code: "missing_exchange_rate", currency: input.chargeCurrency });
  const chargeRate = fxRate ?? 1;
  const displayRate = rateOf(input.displayCurrency);

  const lines: QuoteLine[] = input.lines.map((l) => {
    if (l.product.status !== "published" || !l.variant.is_active) issues.push({ code: "product_unavailable", sku: l.variant.sku });
    if (l.customMeasurements && !l.product.allows_custom_measurements) {
      issues.push({ code: "custom_measurements_not_allowed", sku: l.variant.sku });
    }
    const eur = unitPriceEur(l);
    const compareAt = eur < l.product.price_cents ? l.product.price_cents : null;
    // Regional price applies when charging in that currency and no variant override exists.
    const regional = l.regional && l.regional.currency === input.chargeCurrency && l.variant.price_override_cents == null
      ? (l.product.sale_price_cents != null && l.regional.sale_price_cents != null ? l.regional.sale_price_cents : l.regional.price_cents)
      : null;
    const unitCharge = input.chargeCurrency === "EUR" ? eur : regional ?? convertFromEur(eur, chargeRate);
    return {
      productId: l.product.id,
      variantId: l.variant.id,
      name: l.product.name,
      sku: l.variant.sku,
      size: l.variant.size,
      color: l.variant.color,
      quantity: l.quantity,
      fulfilmentType: l.product.fulfilment_type,
      unitPriceEurCents: eur,
      compareAtEurCents: compareAt,
      unitPriceCents: unitCharge,
      lineTotalCents: unitCharge * l.quantity,
      lineTotalEurCents: eur * l.quantity,
      customMeasurements: l.customMeasurements ?? null,
    };
  });

  const subtotalEur = lines.reduce((s, l) => s + l.lineTotalEurCents, 0);
  const subtotalCharge = lines.reduce((s, l) => s + l.lineTotalCents, 0);

  // Discount
  let discount: DiscountEvaluation | null = null;
  if (input.discountCodeEntered) {
    discount = evaluateDiscount(
      input.discount ?? null,
      input.lines.map((l, i) => ({ productId: l.product.id, categoryId: l.product.category_id, lineTotalEurCents: lines[i].lineTotalEurCents })),
    );
  }
  const discountEur = discount?.ok ? discount.discountEurCents : 0;
  const freeShipping = discount?.ok ? discount.freeShipping : false;
  const merchandiseEur = subtotalEur - discountEur;

  // Shipping
  let zoneCode: string | null = null;
  let options: ShippingOption[] = [];
  let selected: ShippingOption | null = null;
  if (input.country) {
    const zone = findZone(input.zones, input.country);
    zoneCode = zone?.code ?? null;
    const weight = totalWeight(input.lines.map((l) => ({ weightGrams: l.product.weight_grams, quantity: l.quantity })));
    options = shippingOptions(zone, input.methods, { weightGrams: weight, subtotalEurCents: merchandiseEur, freeShipping });
    if (options.length === 0) issues.push({ code: "no_shipping_to_country", country: input.country });
    selected = options.find((o) => o.methodId === input.shippingMethodId) ?? (options.length === 1 ? options[0] : null);
    if (options.length > 0 && !selected) issues.push({ code: "choose_shipping" });
  }
  const shippingEur = selected?.priceEurCents ?? 0;

  // Tax & duties
  let tax: TaxResult | null = null;
  if (input.country && selected) {
    try {
      tax = computeTax({
        country: input.country,
        goodsEurCents: merchandiseEur,
        shippingEurCents: shippingEur,
        methodIncoterm: selected.incoterm,
        rules: input.taxRules,
        countryRates: input.countryRates,
      });
    } catch (e) {
      if (e instanceof Error && e.name === "TaxConfigurationError") issues.push({ code: "tax_not_configured", country: input.country });
      else throw e;
    }
  }
  const taxEur = tax?.taxEurCents ?? 0;
  const dutiesEur = tax?.dutiesEurCents ?? 0;

  const toCharge = (eurCents: number) => (input.chargeCurrency === "EUR" ? eurCents : convertFromEur(eurCents, chargeRate));
  // Percentage discounts are recomputed on the charge-currency subtotal to keep totals consistent.
  const discountCharge = discount?.ok && discount.discount.type === "percent" && input.chargeCurrency !== "EUR"
    ? Math.round((subtotalCharge * discountEur) / Math.max(subtotalEur, 1))
    : toCharge(discountEur);
  const charge = {
    subtotal: subtotalCharge,
    discount: Math.min(discountCharge, subtotalCharge),
    shipping: toCharge(shippingEur),
    tax: toCharge(taxEur),
    duties: toCharge(dutiesEur),
    total: 0,
  };
  charge.total = charge.subtotal - charge.discount + charge.shipping + charge.tax + charge.duties;
  const eur = {
    subtotal: subtotalEur,
    discount: discountEur,
    shipping: shippingEur,
    tax: taxEur,
    duties: dutiesEur,
    total: subtotalEur - discountEur + shippingEur + taxEur + dutiesEur,
  };

  return {
    lines,
    chargeCurrency: input.chargeCurrency,
    displayCurrency: input.displayCurrency,
    fxRate: chargeRate,
    displayRate,
    zoneCode,
    shippingOptions: options,
    selectedShipping: selected,
    discount,
    tax,
    eur,
    charge,
    displayTotal: displayRate != null ? convertFromEur(eur.total, displayRate) : null,
    issues,
  };
}
