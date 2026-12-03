/**
 * Payment provider contract. Every provider (Kosovo acquiring bank, money
 * transfer services, future gateways) implements PaymentAdapter, so a provider
 * can be replaced without touching checkout, orders or the admin.
 *
 * Security rules every adapter must follow:
 *  - never receive, log or store card numbers / CVV (hosted payment page only);
 *  - an order is marked paid ONLY via rb_confirm_payment after a verified
 *    server-to-server notification (cards) or an admin's verification of
 *    received funds (transfers) — never from a browser redirect or screenshot;
 *  - notifications must be signature-verified and de-duplicated.
 */
export interface PaymentOrderContext {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  amountCents: number;
  currency: string;
  email: string;
  fullName: string;
  locale: string;
  /** Where the customer returns after the hosted page (status is NOT trusted). */
  returnUrl: string;
  cancelUrl: string;
  /** Server-to-server notification endpoint. */
  notifyUrl: string;
}

export type PaymentInitiation =
  | { type: "redirect"; url: string }
  | { type: "form_post"; url: string; fields: Record<string, string> }
  | { type: "instructions" };

export type PaymentEventType =
  | "payment.succeeded" | "payment.failed" | "payment.cancelled"
  | "refund.succeeded" | "refund.failed" | "chargeback.opened";

export interface NormalizedPaymentEvent {
  /** Unique id of the notification (used for de-duplication). */
  eventId: string;
  type: PaymentEventType;
  /** Our payments.id (sent to the provider as merchant reference). */
  paymentId: string;
  providerPaymentId: string | null;
  amountCents: number | null;
  currency: string | null;
  reason?: string;
  providerRefundId?: string;
  /** Sanitised payload to store (must not contain card data). */
  safePayload: Record<string, unknown>;
}

export interface RefundResult {
  providerRefundId: string | null;
  status: "succeeded" | "pending" | "failed";
  message?: string;
}

export class PaymentNotConfiguredError extends Error {
  constructor(public readonly adapter: string, public readonly missing: string[]) {
    super(`Payment adapter "${adapter}" is not configured: ${missing.join(", ")}`);
    this.name = "PaymentNotConfiguredError";
  }
}

export class InvalidSignatureError extends Error {
  constructor(message = "Invalid payment notification signature") {
    super(message);
    this.name = "InvalidSignatureError";
  }
}

export interface PaymentAdapter {
  readonly id: string;
  readonly kind: "card" | "manual_transfer";
  /** Human-readable status for Admin > Payments > Methods. */
  describe(): { configured: boolean; missing: string[]; notes: string[] };
  initiate(ctx: PaymentOrderContext): Promise<PaymentInitiation>;
  /** Verify and normalise a server-to-server notification. Throws InvalidSignatureError. */
  parseNotification?(req: { headers: Headers; rawBody: string; url: string }): Promise<NormalizedPaymentEvent>;
  /** Execute a refund at the provider (card). Manual methods record refunds instead. */
  refund?(args: { paymentId: string; providerPaymentId: string; amountCents: number; currency: string; reason: string }): Promise<RefundResult>;
}
