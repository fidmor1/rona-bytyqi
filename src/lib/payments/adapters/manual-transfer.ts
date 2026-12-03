import type { PaymentAdapter, PaymentInitiation } from "@/lib/payments/types";

/**
 * Manual money-transfer workflow (Western Union, MoneyGram, Ria).
 *
 *  1. Customer places the order -> stock / production capacity is reserved
 *     for the method's reservation window (Admin > Payments > Methods).
 *  2. The order page shows the receiving details the owner entered for that
 *     method (only details approved for commercial collection).
 *  3. Customer submits the transfer reference (MTCN / reference number).
 *  4. An administrator checks the funds were actually received in the
 *     provider's agent / business portal and records the received amount.
 *     Only then does rb_confirm_payment mark the order paid.
 *
 * A screenshot or a customer-submitted reference never marks an order paid.
 * Official digital integrations (if a provider grants business API access)
 * can be added as a separate adapter implementing parseNotification().
 */
export const manualTransferAdapter: PaymentAdapter = {
  id: "manual_transfer",
  kind: "manual_transfer",
  describe() {
    return {
      configured: true,
      missing: [],
      notes: [
        "Enter the approved receiving details for each method before enabling it.",
        "Confirm with each provider that receiving payments for a business is permitted for your account type.",
      ],
    };
  },
  async initiate(): Promise<PaymentInitiation> {
    return { type: "instructions" };
  },
};
