import type { DiscountCode } from "@/lib/types";

export type DiscountRejection =
  | "not_found" | "inactive" | "not_started" | "expired" | "exhausted" | "min_subtotal" | "not_applicable";

export interface DiscountLine {
  productId: string;
  categoryId: string | null;
  lineTotalEurCents: number;
}

export type DiscountEvaluation =
  | { ok: true; discountEurCents: number; freeShipping: boolean; discount: DiscountCode }
  | { ok: false; reason: DiscountRejection; minSubtotalCents?: number };

/** Validates a discount code against the cart (pure; usage is re-checked atomically in rb_place_order). */
export function evaluateDiscount(discount: DiscountCode | null, lines: DiscountLine[], now = new Date()): DiscountEvaluation {
  if (!discount) return { ok: false, reason: "not_found" };
  if (!discount.is_active) return { ok: false, reason: "inactive" };
  if (discount.starts_at && new Date(discount.starts_at) > now) return { ok: false, reason: "not_started" };
  if (discount.ends_at && new Date(discount.ends_at) <= now) return { ok: false, reason: "expired" };
  if (discount.max_uses != null && discount.uses_count >= discount.max_uses) return { ok: false, reason: "exhausted" };

  const subtotal = lines.reduce((s, l) => s + l.lineTotalEurCents, 0);
  if (subtotal < discount.min_subtotal_cents) {
    return { ok: false, reason: "min_subtotal", minSubtotalCents: discount.min_subtotal_cents };
  }

  const restricted = discount.product_ids.length > 0 || discount.category_ids.length > 0;
  const eligible = restricted
    ? lines.filter((l) => discount.product_ids.includes(l.productId) || (l.categoryId != null && discount.category_ids.includes(l.categoryId)))
    : lines;
  const eligibleTotal = eligible.reduce((s, l) => s + l.lineTotalEurCents, 0);

  if (discount.type === "free_shipping") {
    return { ok: true, discountEurCents: 0, freeShipping: true, discount };
  }
  if (eligibleTotal === 0) return { ok: false, reason: "not_applicable" };

  const amount = discount.type === "percent"
    ? Math.round((eligibleTotal * discount.value) / 100)
    : Math.min(discount.value, eligibleTotal);
  return { ok: true, discountEurCents: amount, freeShipping: false, discount };
}
