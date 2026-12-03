"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { buildQuote, cartItemSchema, placeOrder, type CheckoutErrorCode, type PlaceOrderResult } from "@/lib/orders/checkout";
import { isCurrency } from "@/lib/money";
import { rateLimit } from "@/lib/server/rate-limit";
import { logError } from "@/lib/server/log";
import type { Incoterm } from "@/lib/types";
import type { I18nText } from "@/lib/i18n/config";

const quoteSchema = z.object({
  items: z.array(cartItemSchema).min(1).max(50),
  country: z.string().regex(/^[A-Z]{2}$/).nullable(),
  shippingMethodId: z.string().uuid().nullable().optional(),
  discountCode: z.string().trim().max(40).nullable().optional(),
  displayCurrency: z.string().refine(isCurrency),
  paymentMethod: z.string().max(40).nullable().optional(),
});

export interface QuoteView {
  ok: true;
  lines: { variantId: string; name: I18nText; size: string; color: string; quantity: number; unitEur: number; totalEur: number; fulfilmentType: string }[];
  chargeCurrency: string;
  eur: { subtotal: number; discount: number; shipping: number; tax: number; duties: number; total: number };
  charge: { total: number };
  shippingOptions: { methodId: string; name: I18nText; carrier: string; priceEurCents: number; isFree: boolean; minDays: number | null; maxDays: number | null; incoterm: Incoterm }[];
  selectedShippingId: string | null;
  incoterm: Incoterm | null;
  includedVatEur: number;
  discount: { applied: boolean; rejected: boolean };
  issues: string[];
  paymentMethods: { code: string; kind: string; name: I18nText; description: I18nText }[];
  unavailableVariantIds: string[];
}

export async function quoteAction(raw: unknown): Promise<QuoteView | { ok: false; error: CheckoutErrorCode }> {
  const parsed = quoteSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid_input" };
  if (!(await rateLimit("quote", 120, 600))) return { ok: false, error: "rate_limited" };
  try {
    const { quote, data } = await buildQuote(parsed.data);
    const unavailable = new Set<string>(data.missingVariantIds);
    data.lines.forEach((l) => { if (l.product.status !== "published" || !l.variant.is_active) unavailable.add(l.variant.id); });
    return {
      ok: true,
      lines: quote.lines.map((l) => ({ variantId: l.variantId, name: l.name, size: l.size, color: l.color, quantity: l.quantity, unitEur: l.unitPriceEurCents, totalEur: l.lineTotalEurCents, fulfilmentType: l.fulfilmentType })),
      chargeCurrency: quote.chargeCurrency,
      eur: quote.eur,
      charge: { total: quote.charge.total },
      shippingOptions: quote.shippingOptions.map((o) => ({ methodId: o.methodId, name: o.name, carrier: o.carrier, priceEurCents: o.priceEurCents, isFree: o.isFree, minDays: o.minDays, maxDays: o.maxDays, incoterm: o.incoterm })),
      selectedShippingId: quote.selectedShipping?.methodId ?? null,
      incoterm: quote.tax?.incoterm ?? quote.selectedShipping?.incoterm ?? null,
      includedVatEur: quote.tax?.includedVatEurCents ?? 0,
      discount: { applied: Boolean(quote.discount?.ok), rejected: Boolean(parsed.data.discountCode && quote.discount && !quote.discount.ok) },
      issues: quote.issues.map((i) => i.code),
      paymentMethods: data.paymentMethods.map((m) => ({ code: m.code, kind: m.kind, name: m.display_name, description: m.description })),
      unavailableVariantIds: [...unavailable],
    };
  } catch (e) {
    await logError("checkout.quote", e);
    return { ok: false, error: "server_error" };
  }
}

export async function placeOrderAction(raw: unknown): Promise<PlaceOrderResult> {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  return placeOrder(raw, { userId: user?.id ?? null, userEmail: user?.email ?? null });
}
