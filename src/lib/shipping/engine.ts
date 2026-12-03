import type { Incoterm, ShippingMethod, ShippingZone } from "@/lib/types";

/**
 * Shipping rate engine (pure). Prices and delivery estimates come ONLY from
 * the owner's configuration in Admin > Shipping — nothing is assumed. A method
 * without a configured price is never offered.
 */

export function findZone(zones: ShippingZone[], country: string): ShippingZone | null {
  const c = country.toUpperCase();
  const active = zones.filter((z) => z.is_active);
  return active.find((z) => z.countries.includes(c)) ?? active.find((z) => z.is_rest_of_world) ?? null;
}

export interface ShippingOption {
  methodId: string;
  code: string;
  name: ShippingMethod["name"];
  carrier: string;
  priceEurCents: number;
  isFree: boolean;
  minDays: number | null;
  maxDays: number | null;
  incoterm: Incoterm;
}

export interface ShippingContext {
  /** Total parcel weight in grams, or null when a product has no weight recorded. */
  weightGrams: number | null;
  /** Merchandise value after discounts, EUR cents (used for free-shipping thresholds). */
  subtotalEurCents: number;
  /** A discount code granting free shipping. */
  freeShipping?: boolean;
}

export function priceForMethod(method: ShippingMethod, ctx: ShippingContext): number | null {
  const tiers = [...(method.weight_tiers ?? [])].sort((a, b) => a.max_grams - b.max_grams);
  if (tiers.length > 0 && ctx.weightGrams != null) {
    const tier = tiers.find((t) => ctx.weightGrams! <= t.max_grams);
    if (tier) return tier.price_cents;
    // Heavier than the largest tier: only a flat price can apply.
    return method.price_cents ?? null;
  }
  // Weight unknown or no tiers: flat price only.
  return method.price_cents ?? null;
}

export function shippingOptions(zone: ShippingZone | null, methods: ShippingMethod[], ctx: ShippingContext): ShippingOption[] {
  if (!zone) return [];
  return methods
    .filter((m) => m.zone_id === zone.id && m.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((m) => {
      const base = priceForMethod(m, ctx);
      if (base == null) return [];
      const free = Boolean(ctx.freeShipping) || (m.free_over_cents != null && ctx.subtotalEurCents >= m.free_over_cents);
      return [{
        methodId: m.id,
        code: m.code,
        name: m.name,
        carrier: m.carrier,
        priceEurCents: free ? 0 : base,
        isFree: free,
        minDays: m.min_delivery_days,
        maxDays: m.max_delivery_days,
        incoterm: m.incoterm ?? zone.default_incoterm,
      }];
    });
}

/** Sum the parcel weight; null if any line lacks a weight. */
export function totalWeight(lines: { weightGrams: number | null; quantity: number }[]): number | null {
  let sum = 0;
  for (const l of lines) {
    if (l.weightGrams == null) return null;
    sum += l.weightGrams * l.quantity;
  }
  return sum;
}
