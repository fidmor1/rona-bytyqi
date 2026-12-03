import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { publicEnv, serverEnv } from "@/lib/env";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { isCurrency } from "@/lib/money";
import { getAdapter } from "@/lib/payments/registry";
import type { PaymentInitiation } from "@/lib/payments/types";
import { computeQuote, type Quote, type QuoteLineInput } from "@/lib/pricing/quote";
import { parseDbError } from "@/lib/server/db-errors";
import { logError } from "@/lib/server/log";
import { rateLimit } from "@/lib/server/rate-limit";
import { hashToken, orderAccessToken } from "@/lib/server/tokens";
import { createServiceClient } from "@/lib/supabase/service";
import type {
  DiscountCode, PaymentMethodRow, Product, ProductVariant, RegionalPrice, ShippingMethod, ShippingZone, TaxRule,
} from "@/lib/types";

/* ------------------------------------------------------------------------ */
/* Input validation                                                          */
/* ------------------------------------------------------------------------ */

export const cartItemSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(20),
  customMeasurements: z.record(z.string().max(40), z.string().max(80)).nullable().optional()
    .refine((v) => !v || Object.keys(v).length <= 20, "Too many measurements"),
});
export type CartItemInput = z.infer<typeof cartItemSchema>;

const country = z.string().regex(/^[A-Z]{2}$/);

export const checkoutSchema = z.object({
  idempotencyKey: z.string().uuid(),
  locale: z.string().refine(isLocale),
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(40).regex(/^[+0-9 ()./-]+$/),
  country,
  region: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().min(1).max(80),
  postalCode: z.string().trim().max(20).optional().default(""),
  line1: z.string().trim().min(3).max(160),
  line2: z.string().trim().max(160).optional().default(""),
  shippingMethodId: z.string().uuid(),
  paymentMethod: z.string().min(2).max(40),
  discountCode: z.string().trim().max(40).optional().default(""),
  displayCurrency: z.string().refine(isCurrency),
  customerNote: z.string().trim().max(1000).optional().default(""),
  marketingOptIn: z.boolean().default(false),
  acceptTerms: z.literal(true),
  items: z.array(cartItemSchema).min(1).max(50),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/* ------------------------------------------------------------------------ */
/* Data loading                                                              */
/* ------------------------------------------------------------------------ */

export interface CheckoutData {
  lines: QuoteLineInput[];
  missingVariantIds: string[];
  zones: ShippingZone[];
  methods: ShippingMethod[];
  taxRules: TaxRule[];
  countryRates: Record<string, number>;
  rates: Record<string, number>;
  paymentMethods: PaymentMethodRow[];
}

/** Enabled payment methods whose adapter is actually configured. */
export async function availablePaymentMethods(): Promise<PaymentMethodRow[]> {
  const db = createServiceClient();
  const { data, error } = await db.from("payment_methods").select("*").eq("is_enabled", true).order("sort_order");
  if (error) throw error;
  return (data as PaymentMethodRow[]).filter((m) => {
    try {
      return getAdapter(m.adapter, m.kind).describe().configured;
    } catch {
      return false;
    }
  });
}

export async function loadCheckoutData(items: CartItemInput[]): Promise<CheckoutData> {
  const db = createServiceClient();
  const variantIds = [...new Set(items.map((i) => i.variantId))];
  const { data: variants, error: vErr } = await db.from("product_variants").select("*").in("id", variantIds);
  if (vErr) throw vErr;
  const productIds = [...new Set((variants ?? []).map((v) => v.product_id))];
  const [products, regional, zones, methods, taxRules, countryRates, rates, paymentMethods] = await Promise.all([
    db.from("products").select("*").in("id", productIds.length ? productIds : ["00000000-0000-0000-0000-000000000000"]),
    db.from("product_prices").select("*").in("product_id", productIds.length ? productIds : ["00000000-0000-0000-0000-000000000000"]),
    db.from("shipping_zones").select("*").eq("is_active", true),
    db.from("shipping_methods").select("*").eq("is_active", true),
    db.from("tax_rules").select("*").eq("is_active", true),
    db.from("tax_country_rates").select("*"),
    db.from("exchange_rates").select("*"),
    availablePaymentMethods(),
  ]);
  for (const r of [products, regional, zones, methods, taxRules, countryRates, rates]) if (r.error) throw r.error;

  const productById = new Map((products.data as Product[]).map((p) => [p.id, p]));
  const variantById = new Map((variants as ProductVariant[]).map((v) => [v.id, v]));
  const lines: QuoteLineInput[] = [];
  const missing: string[] = [];
  for (const item of items) {
    const v = variantById.get(item.variantId);
    const p = v ? productById.get(v.product_id) : undefined;
    if (!v || !p) {
      missing.push(item.variantId);
      continue;
    }
    lines.push({
      product: p,
      variant: v,
      quantity: item.quantity,
      regional: null,
      customMeasurements: item.customMeasurements && Object.keys(item.customMeasurements).length ? item.customMeasurements : null,
    });
  }
  const regionalRows = regional.data as RegionalPrice[];
  return {
    lines: lines.map((l) => ({ ...l, regional: regionalRows.find((r) => r.product_id === l.product.id) ?? null })),
    missingVariantIds: missing,
    zones: zones.data as ShippingZone[],
    methods: (methods.data as ShippingMethod[]).map((m) => ({ ...m, weight_tiers: m.weight_tiers ?? [] })),
    taxRules: taxRules.data as TaxRule[],
    countryRates: Object.fromEntries((countryRates.data ?? []).map((r: { country: string; vat_rate_percent: number }) => [r.country, Number(r.vat_rate_percent)])),
    rates: Object.fromEntries((rates.data ?? []).map((r: { currency: string; rate: number }) => [r.currency, Number(r.rate)])),
    paymentMethods,
  };
}

async function loadDiscount(code: string): Promise<DiscountCode | null> {
  if (!code) return null;
  const { data } = await createServiceClient().from("discount_codes").select("*").ilike("code", code).maybeSingle();
  return (data as DiscountCode) ?? null;
}

export interface QuoteRequest {
  items: CartItemInput[];
  country: string | null;
  shippingMethodId?: string | null;
  discountCode?: string | null;
  displayCurrency: string;
  paymentMethod?: string | null;
}

export async function buildQuote(req: QuoteRequest): Promise<{ quote: Quote; data: CheckoutData; discount: DiscountCode | null }> {
  const data = await loadCheckoutData(req.items);
  const discount = await loadDiscount(req.discountCode?.trim() ?? "");
  const method = data.paymentMethods.find((m) => m.code === req.paymentMethod) ?? data.paymentMethods[0];
  const quote = computeQuote({
    lines: data.lines,
    country: req.country,
    shippingMethodId: req.shippingMethodId,
    discount,
    discountCodeEntered: req.discountCode?.trim() || null,
    zones: data.zones,
    methods: data.methods,
    taxRules: data.taxRules,
    countryRates: data.countryRates,
    chargeCurrency: method?.charge_currency ?? "EUR",
    displayCurrency: req.displayCurrency,
    rates: data.rates,
  });
  for (const id of data.missingVariantIds) quote.issues.push({ code: "product_unavailable", sku: id });
  return { quote, data, discount };
}

/* ------------------------------------------------------------------------ */
/* Place order                                                               */
/* ------------------------------------------------------------------------ */

export type PlaceOrderResult =
  | {
      ok: true;
      orderId: string;
      orderNumber: string;
      accessToken: string;
      orderUrl: string;
      payment: PaymentInitiation;
    }
  | { ok: false; error: CheckoutErrorCode; detail?: string };

export type CheckoutErrorCode =
  | "invalid_input" | "rate_limited" | "empty_cart" | "product_unavailable" | "out_of_stock" | "no_capacity"
  | "price_changed" | "discount_invalid" | "no_shipping" | "tax_not_configured" | "payment_unavailable"
  | "missing_exchange_rate" | "server_error";

const DB_ERROR_MAP: Record<string, CheckoutErrorCode> = {
  EMPTY_CART: "empty_cart",
  PRODUCT_UNAVAILABLE: "product_unavailable",
  OUT_OF_STOCK: "out_of_stock",
  NO_CAPACITY: "no_capacity",
  PRICE_CHANGED: "price_changed",
  DISCOUNT_UNAVAILABLE: "discount_invalid",
  DISCOUNT_ALREADY_USED: "discount_invalid",
  PAYMENT_METHOD_UNAVAILABLE: "payment_unavailable",
};

export async function placeOrder(raw: unknown, opts: { userId?: string | null; userEmail?: string | null } = {}): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid_input", detail: parsed.error.issues.map((i) => i.path.join(".")).join(", ") };
  const input = parsed.data;

  if (!(await rateLimit("checkout", 10, 600))) return { ok: false, error: "rate_limited" };
  if (!(await rateLimit("checkout-email", 6, 600, input.email))) return { ok: false, error: "rate_limited" };

  try {
    const { quote, data, discount } = await buildQuote({
      items: input.items,
      country: input.country,
      shippingMethodId: input.shippingMethodId,
      discountCode: input.discountCode,
      displayCurrency: input.displayCurrency,
      paymentMethod: input.paymentMethod,
    });

    const method = data.paymentMethods.find((m) => m.code === input.paymentMethod);
    if (!method) return { ok: false, error: "payment_unavailable" };

    for (const issue of quote.issues) {
      switch (issue.code) {
        case "product_unavailable": return { ok: false, error: "product_unavailable", detail: issue.sku };
        case "custom_measurements_not_allowed": return { ok: false, error: "invalid_input", detail: issue.sku };
        case "no_shipping_to_country": return { ok: false, error: "no_shipping" };
        case "choose_shipping": return { ok: false, error: "no_shipping" };
        case "tax_not_configured": return { ok: false, error: "tax_not_configured" };
        case "missing_exchange_rate": return { ok: false, error: "missing_exchange_rate" };
      }
    }
    if (!quote.selectedShipping || quote.selectedShipping.methodId !== input.shippingMethodId) {
      return { ok: false, error: "no_shipping" };
    }
    if (input.discountCode && !quote.discount?.ok) return { ok: false, error: "discount_invalid" };

    const orderId = randomUUID();
    const accessToken = orderAccessToken(orderId);
    const shippingMethod = data.methods.find((m) => m.id === quote.selectedShipping!.methodId);
    const address = {
      full_name: input.fullName, phone: input.phone, country: input.country, region: input.region || null,
      city: input.city, postal_code: input.postalCode || null, line1: input.line1, line2: input.line2 || null,
    };

    const payload = {
      order_id: orderId,
      idempotency_key: input.idempotencyKey,
      access_token_hash: hashToken(accessToken),
      user_id: opts.userId && opts.userEmail?.toLowerCase() === input.email ? opts.userId : null,
      email: input.email,
      full_name: input.fullName,
      phone: input.phone,
      locale: input.locale,
      shipping_address: address,
      billing_address: address,
      payment_method: method.code,
      currency: quote.chargeCurrency,
      display_currency: input.displayCurrency,
      fx_rate: quote.fxRate,
      subtotal_cents: quote.charge.subtotal,
      discount_cents: quote.charge.discount,
      shipping_cents: quote.charge.shipping,
      tax_cents: quote.charge.tax,
      duties_cents: quote.charge.duties,
      total_cents: quote.charge.total,
      total_eur_cents: quote.eur.total,
      discount_code: quote.discount?.ok ? quote.discount.discount.code : null,
      discount_id: quote.discount?.ok ? discount?.id : null,
      shipping_method_id: quote.selectedShipping.methodId,
      shipping_method_name: shippingMethod ? `${shippingMethod.carrier.toUpperCase()} · ${shippingMethod.name.en ?? shippingMethod.code}` : null,
      shipping_zone_code: quote.zoneCode,
      incoterm: quote.tax?.incoterm ?? quote.selectedShipping.incoterm,
      tax_breakdown: { ...(quote.tax?.breakdown ?? {}), treatment: quote.tax?.treatment ?? "not_configured",
        included_vat_eur_cents: quote.tax?.includedVatEurCents ?? 0, eur: quote.eur, fx_rate: quote.fxRate },
      customer_note: input.customerNote,
      marketing_opt_in: input.marketingOptIn,
      items: quote.lines.map((l) => ({
        variant_id: l.variantId,
        quantity: l.quantity,
        unit_price_cents: l.unitPriceCents,
        unit_price_eur_cents: l.unitPriceEurCents,
        discount_cents: 0,
        line_total_cents: l.lineTotalCents,
        custom_measurements: l.customMeasurements,
      })),
    };

    const db = createServiceClient();
    const { data: placed, error } = await db.rpc("rb_place_order", { p: payload });
    if (error) {
      const be = parseDbError(error);
      if (be && DB_ERROR_MAP[be.code]) return { ok: false, error: DB_ERROR_MAP[be.code], detail: be.detail };
      await logError("checkout.place_order", error, { idempotencyKey: input.idempotencyKey });
      return { ok: false, error: "server_error" };
    }
    const result = placed as { order_id: string; order_number: string; duplicate: boolean };
    const token = orderAccessToken(result.order_id);
    const orderUrl = `${publicEnv.siteUrl}/${input.locale}/order/${result.order_number}?token=${token}`;

    if (input.marketingOptIn) {
      await db.from("newsletter_subscribers").upsert(
        { email: input.email, locale: input.locale, status: "subscribed", source: "checkout", consent_at: new Date().toISOString(), confirmed_at: new Date().toISOString() },
        { onConflict: "email", ignoreDuplicates: true },
      );
    }

    const staff = serverEnv.staffNotificationEmail;
    if (staff && !result.duplicate) {
      await db.rpc("rb_enqueue_email", {
        p_to: staff, p_template: "admin_new_order", p_locale: "en", p_vars: {}, p_order: result.order_id,
        p_dedupe: `order:${result.order_id}:staff`,
      });
    }

    const payment = await initiatePayment(result.order_id, input.locale as Locale, orderUrl);
    return { ok: true, orderId: result.order_id, orderNumber: result.order_number, accessToken: token, orderUrl, payment };
  } catch (e) {
    await logError("checkout", e, { idempotencyKey: input.idempotencyKey });
    return { ok: false, error: "server_error" };
  }
}

/** Starts (or restarts) the payment for an unpaid order. */
export async function initiatePayment(orderId: string, locale: Locale, orderUrl: string): Promise<PaymentInitiation> {
  const db = createServiceClient();
  const { data: order, error } = await db.from("orders").select("*").eq("id", orderId).single();
  if (error) throw error;
  const { data: method } = await db.from("payment_methods").select("*").eq("code", order.payment_method).single();
  const m = method as PaymentMethodRow;
  if (m.kind === "manual_transfer") return { type: "instructions" };
  if (order.status !== "awaiting_payment") return { type: "instructions" };

  // Reuse a pending payment row; create a fresh attempt after a failure.
  let { data: payment } = await db.from("payments").select("*").eq("order_id", orderId).eq("status", "pending")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!payment) {
    const ins = await db.from("payments").insert({
      order_id: orderId, method_code: m.code, provider: m.adapter, amount_cents: order.total_cents, currency: order.currency, status: "pending",
    }).select().single();
    if (ins.error) throw ins.error;
    payment = ins.data;
  }
  const adapter = getAdapter(m.adapter, m.kind);
  if (payment.provider !== adapter.id) await db.from("payments").update({ provider: adapter.id }).eq("id", payment.id);
  return adapter.initiate({
    orderId,
    orderNumber: order.order_number,
    paymentId: payment.id,
    amountCents: payment.amount_cents,
    currency: payment.currency,
    email: order.email,
    fullName: order.full_name,
    locale,
    returnUrl: `${orderUrl}${orderUrl.includes("?") ? "&" : "?"}return=1`,
    cancelUrl: `${orderUrl}${orderUrl.includes("?") ? "&" : "?"}cancelled=1`,
    notifyUrl: `${publicEnv.siteUrl}/api/payments/webhook/${adapter.id}`,
  });
}
