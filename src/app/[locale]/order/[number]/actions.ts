"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { initiatePayment } from "@/lib/orders/checkout";
import { loadOrderForViewer } from "@/lib/orders/view";
import { orderAccessToken } from "@/lib/server/tokens";
import { rateLimit } from "@/lib/server/rate-limit";
import { logError, audit } from "@/lib/server/log";
import { publicEnv } from "@/lib/env";
import { isLocale } from "@/lib/i18n/config";
import type { PaymentInitiation } from "@/lib/payments/types";

const refSchema = z.object({ number: z.string().max(40), token: z.string().max(200).optional().default(""), reference: z.string().trim().min(4).max(60) });

/**
 * Stores the transfer reference (e.g. MTCN) the customer typed. This NEVER
 * marks the order as paid: staff verify receipt of funds in the admin.
 */
export async function submitTransferReference(_: { ok: boolean; error?: string }, form: FormData): Promise<{ ok: boolean; error?: string }> {
  const parsed = refSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await rateLimit("transfer-ref", 8, 3600))) return { ok: false, error: "rate" };
  const view = await loadOrderForViewer(parsed.data.number, parsed.data.token);
  if (!view || view.method?.kind !== "manual_transfer" || view.order.payment_status === "paid") return { ok: false, error: "invalid" };
  const pending = view.payments.find((p) => p.status === "pending" || p.status === "processing");
  if (!pending) return { ok: false, error: "invalid" };
  const db = createServiceClient();
  const { error } = await db.from("payments").update({ customer_reference: parsed.data.reference, customer_reference_at: new Date().toISOString() }).eq("id", pending.id);
  if (error) { await logError("order.transfer_reference", error); return { ok: false, error: "server" }; }
  await db.from("order_events").insert({ order_id: view.order.id, type: "payment", message: `Customer submitted transfer reference: ${parsed.data.reference}`, actor_label: "customer" });
  await audit({ actorId: null, actorLabel: "customer", action: "payment.reference_submitted", entity: "payments", entityId: pending.id, after: { order: view.order.order_number, reference: parsed.data.reference } });
  revalidatePath(`/[locale]/order/[number]`, "page");
  return { ok: true };
}

export async function retryPayment(number: string, token: string, locale: string): Promise<PaymentInitiation | { error: string }> {
  if (!(await rateLimit("retry-payment", 10, 600))) return { error: "rate" };
  const view = await loadOrderForViewer(number, token);
  if (!view || view.order.status !== "awaiting_payment" || view.method?.kind !== "card") return { error: "invalid" };
  try {
    const url = `${publicEnv.siteUrl}/${isLocale(locale) ? locale : "en"}/order/${view.order.order_number}?token=${orderAccessToken(view.order.id)}`;
    return await initiatePayment(view.order.id, isLocale(locale) ? locale : "en", url);
  } catch (e) {
    await logError("order.retry_payment", e);
    return { error: "server" };
  }
}
