import type { PaymentAdapter, PaymentInitiation, PaymentOrderContext, NormalizedPaymentEvent, RefundResult } from "@/lib/payments/types";
import { PaymentNotConfiguredError } from "@/lib/payments/types";

/**
 * Visa / Mastercard via a Kosovo acquiring bank's HOSTED PAYMENT PAGE
 * (e.g. ProCredit Bank Kosovo, Raiffeisen Bank Kosovo, or another licensed
 * acquirer). The customer enters card details on the bank's 3-D Secure page;
 * this application never sees card data.
 *
 * STATUS: INTERFACE READY — BANK-SPECIFIC MESSAGE FORMAT NOT IMPLEMENTED.
 * Kosovo acquirers each use their own gateway/protocol. The request fields,
 * hashing algorithm, callback format and refund API must be implemented from
 * the bank's official merchant integration documentation, then tested in the
 * bank's test environment, BEFORE this adapter is marked implemented and the
 * "card" payment method is enabled. See docs/INTEGRATIONS.md § Card payments.
 *
 * Required environment (server-only):
 *   BANK_HPP_ACQUIRER        e.g. "procredit" | "raiffeisen" (selects the protocol)
 *   BANK_HPP_GATEWAY_URL     hosted payment page / API base URL from the bank
 *   BANK_HPP_MERCHANT_ID     merchant / client id
 *   BANK_HPP_TERMINAL_ID     terminal id (if the bank uses one)
 *   BANK_HPP_SECRET_KEY      store key / HMAC secret for request & callback signing
 */
const IMPLEMENTED = false;

const REQUIRED = ["BANK_HPP_ACQUIRER", "BANK_HPP_GATEWAY_URL", "BANK_HPP_MERCHANT_ID", "BANK_HPP_SECRET_KEY"] as const;

function missingEnv(): string[] {
  return REQUIRED.filter((k) => !process.env[k]);
}

export const bankHppAdapter: PaymentAdapter = {
  id: "bank_hpp",
  kind: "card",

  describe() {
    const missing = missingEnv();
    const notes: string[] = [];
    if (!IMPLEMENTED) notes.push("Bank-specific protocol not implemented yet — requires the acquiring bank's official integration documentation and test credentials.");
    return { configured: IMPLEMENTED && missing.length === 0, missing: IMPLEMENTED ? missing : [...missing, "bank protocol implementation"], notes };
  },

  async initiate(_ctx: PaymentOrderContext): Promise<PaymentInitiation> {
    const d = this.describe();
    if (!d.configured) throw new PaymentNotConfiguredError(this.id, d.missing);
    // Implementation outline (per bank spec):
    //  1. Build the bank's request fields: merchant id, our paymentId as order reference,
    //     amount in minor units, ISO-4217 numeric currency, returnUrl/cancelUrl, notifyUrl,
    //     language, transaction type "Auth" (sale) with 3-D Secure.
    //  2. Sign the fields exactly as specified (hash order, algorithm, encoding).
    //  3. Return { type: "form_post", url: BANK_HPP_GATEWAY_URL, fields } or a redirect URL
    //     obtained from the bank's session-creation API.
    throw new Error("bank_hpp: not implemented");
  },

  async parseNotification(_req): Promise<NormalizedPaymentEvent> {
    // Implementation outline:
    //  1. Parse the callback body in the bank's format.
    //  2. Recompute and constant-time-compare the signature (lib/payments/signature.ts);
    //     throw InvalidSignatureError on mismatch.
    //  3. Map the bank's response / 3-D Secure codes to payment.succeeded | payment.failed.
    //  4. Return amount + currency as reported by the bank (they are re-checked against
    //     the order in rb_confirm_payment) and strip any card data (keep masked PAN at most).
    throw new Error("bank_hpp: not implemented");
  },

  async refund(_args): Promise<RefundResult> {
    // Use the bank's refund/credit API when available; otherwise refunds are executed
    // in the bank's merchant portal and recorded in Admin as "manual".
    throw new Error("bank_hpp: refund not implemented");
  },
};
