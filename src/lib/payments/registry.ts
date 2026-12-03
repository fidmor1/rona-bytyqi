import type { PaymentAdapter } from "@/lib/payments/types";
import { bankHppAdapter } from "@/lib/payments/adapters/bank-hpp";
import { manualTransferAdapter } from "@/lib/payments/adapters/manual-transfer";
import { testGatewayAdapter } from "@/lib/payments/adapters/test-gateway";

/**
 * Adapter registry. payment_methods.adapter selects the implementation, so
 * switching acquirer = add an adapter + change one column, no checkout change.
 */
const adapters: Record<string, PaymentAdapter> = {
  [bankHppAdapter.id]: bankHppAdapter,
  [manualTransferAdapter.id]: manualTransferAdapter,
};

export function testGatewayAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ALLOW_TEST_PAYMENT_PROVIDER === "true";
}

export function getAdapter(adapterId: string, kind?: "card" | "manual_transfer"): PaymentAdapter {
  // In development/test, card payments can be routed to the local test gateway.
  if (kind === "card" && testGatewayAllowed()) return testGatewayAdapter;
  if (adapterId === testGatewayAdapter.id) {
    if (!testGatewayAllowed()) throw new Error("Test gateway is not allowed in this environment");
    return testGatewayAdapter;
  }
  const a = adapters[adapterId];
  if (!a) throw new Error(`Unknown payment adapter: ${adapterId}`);
  return a;
}

export function adapterForNotification(providerId: string): PaymentAdapter | null {
  if (providerId === testGatewayAdapter.id) return testGatewayAllowed() ? testGatewayAdapter : null;
  const a = adapters[providerId];
  return a?.parseNotification ? a : null;
}

export function listAdapters(): PaymentAdapter[] {
  return Object.values(adapters);
}
