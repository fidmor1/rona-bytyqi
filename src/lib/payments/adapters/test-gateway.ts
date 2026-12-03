import { randomUUID } from "node:crypto";
import type { NormalizedPaymentEvent, PaymentAdapter, PaymentInitiation, PaymentOrderContext } from "@/lib/payments/types";
import { InvalidSignatureError } from "@/lib/payments/types";
import { hmacSha256Hex, safeEqual } from "@/lib/payments/signature";

/**
 * LOCAL TEST GATEWAY — development and automated tests ONLY.
 * It imitates a bank hosted payment page so the complete checkout ->
 * notification -> paid flow can be exercised without a real acquirer.
 * It is unreachable when NODE_ENV=production (see registry.ts and the
 * /api/payments/test-gateway route), and it never moves real money.
 */
export const TEST_GATEWAY_HEADER = "x-test-gateway-signature";

function secret(): string {
  return process.env.TEST_GATEWAY_SECRET || "local-test-gateway-secret";
}

export function signTestNotification(body: string): string {
  return hmacSha256Hex(secret(), body);
}

export function buildTestNotification(args: {
  paymentId: string; outcome: "approved" | "declined"; amountCents: number; currency: string; eventId?: string;
}) {
  const body = JSON.stringify({
    event_id: args.eventId ?? randomUUID(),
    payment_id: args.paymentId,
    transaction_id: `TEST-${args.paymentId.slice(0, 8)}`,
    outcome: args.outcome,
    amount_cents: args.amountCents,
    currency: args.currency,
  });
  return { body, signature: signTestNotification(body) };
}

export const testGatewayAdapter: PaymentAdapter = {
  id: "test_gateway",
  kind: "card",
  describe() {
    return { configured: process.env.NODE_ENV !== "production", missing: [], notes: ["Local test gateway — never available in production."] };
  },
  async initiate(ctx: PaymentOrderContext): Promise<PaymentInitiation> {
    if (process.env.NODE_ENV === "production") throw new Error("Test gateway is disabled in production");
    const u = new URL("/api/payments/test-gateway", ctx.notifyUrl);
    u.searchParams.set("payment", ctx.paymentId);
    u.searchParams.set("return", ctx.returnUrl);
    return { type: "redirect", url: u.toString() };
  },
  async parseNotification({ headers, rawBody }): Promise<NormalizedPaymentEvent> {
    const sig = headers.get(TEST_GATEWAY_HEADER) ?? "";
    if (!safeEqual(sig, signTestNotification(rawBody))) throw new InvalidSignatureError();
    const b = JSON.parse(rawBody) as {
      event_id: string; payment_id: string; transaction_id: string; outcome: string; amount_cents: number; currency: string;
    };
    return {
      eventId: b.event_id,
      type: b.outcome === "approved" ? "payment.succeeded" : "payment.failed",
      paymentId: b.payment_id,
      providerPaymentId: b.transaction_id,
      amountCents: b.amount_cents,
      currency: b.currency,
      reason: b.outcome === "approved" ? undefined : "Declined by test gateway",
      safePayload: b,
    };
  },
  async refund({ amountCents }) {
    return { providerRefundId: `TEST-RF-${randomUUID().slice(0, 8)}`, status: "succeeded", message: `Refunded ${amountCents}` };
  },
};
