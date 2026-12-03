import "server-only";
import { adapterForNotification } from "@/lib/payments/registry";
import { InvalidSignatureError } from "@/lib/payments/types";
import { parseDbError } from "@/lib/server/db-errors";
import { logError } from "@/lib/server/log";
import { createServiceClient } from "@/lib/supabase/service";

export interface NotificationOutcome {
  status: number;
  body: { received: boolean; duplicate?: boolean; result?: string; error?: string };
}

/**
 * Handles a server-to-server payment notification:
 *  1. verify the signature (adapter) — reject forgeries,
 *  2. de-duplicate on (provider, event id) — retries are acknowledged once,
 *  3. check the payment belongs to this provider,
 *  4. apply it through the idempotent database functions.
 * Returning 5xx asks the provider to retry; business rejections return 200
 * (retrying would not help) and flag the order for attention.
 */
export async function processPaymentNotification(
  providerId: string,
  req: { headers: Headers; rawBody: string; url: string },
): Promise<NotificationOutcome> {
  const adapter = adapterForNotification(providerId);
  if (!adapter?.parseNotification) return { status: 404, body: { received: false, error: "unknown provider" } };

  let event;
  try {
    event = await adapter.parseNotification(req);
  } catch (e) {
    if (e instanceof InvalidSignatureError) {
      await logError("payments.webhook.signature", e, { providerId });
      return { status: 401, body: { received: false, error: "invalid signature" } };
    }
    await logError("payments.webhook.parse", e, { providerId });
    return { status: 400, body: { received: false, error: "unparseable" } };
  }

  const db = createServiceClient();
  const { data: firstTime, error: recErr } = await db.rpc("rb_record_payment_event", {
    p_provider: providerId, p_event_id: event.eventId, p_event_type: event.type, p_signature_valid: true,
    p_payload: event.safePayload, p_payment_id: null,
  });
  if (recErr) {
    await logError("payments.webhook.record", recErr, { providerId, eventId: event.eventId });
    return { status: 500, body: { received: false, error: "storage" } };
  }
  if (!firstTime) {
    const { data: prev } = await db.from("payment_events").select("processed_at").eq("provider", providerId).eq("event_id", event.eventId).single();
    if (prev?.processed_at) return { status: 200, body: { received: true, duplicate: true } };
    // previous attempt failed before completion: process again (DB functions are idempotent)
  }

  const markProcessed = (error?: string) =>
    db.from("payment_events")
      .update({ processed_at: error ? null : new Date().toISOString(), processing_error: error ?? null, payment_id: event.paymentId })
      .eq("provider", providerId).eq("event_id", event.eventId);

  const { data: payment } = await db.from("payments").select("id, provider, order_id, status").eq("id", event.paymentId).maybeSingle();
  if (!payment || payment.provider !== providerId) {
    await markProcessed("payment not found for provider");
    await logError("payments.webhook.unknown_payment", new Error("Payment not found"), { providerId, paymentId: event.paymentId });
    return { status: 200, body: { received: true, result: "ignored" } };
  }

  try {
    if (event.type === "payment.succeeded") {
      const { data, error } = await db.rpc("rb_confirm_payment", {
        p_payment_id: payment.id,
        p_received_amount: event.amountCents,
        p_received_currency: event.currency,
        p_provider_payment_id: event.providerPaymentId,
        p_source: `${providerId} notification`,
        p_actor: null,
        p_actor_label: providerId,
        p_note: null,
      });
      if (error) {
        const be = parseDbError(error);
        if (be?.code === "AMOUNT_MISMATCH" || be?.code === "INVALID") {
          await db.from("orders").update({ requires_attention: true, attention_reason: `Payment notification rejected: ${be.detail}` }).eq("id", payment.order_id);
          await markProcessed(be.detail);
          return { status: 200, body: { received: true, result: "rejected" } };
        }
        throw error;
      }
      await markProcessed();
      return { status: 200, body: { received: true, result: (data as { status: string }).status } };
    }

    if (event.type === "payment.failed" || event.type === "payment.cancelled") {
      const { error } = await db.rpc("rb_fail_payment", {
        p_payment_id: payment.id, p_reason: event.reason ?? event.type, p_status: event.type === "payment.failed" ? "failed" : "cancelled",
      });
      if (error) throw error;
      await markProcessed();
      return { status: 200, body: { received: true, result: "failed" } };
    }

    if (event.type === "refund.succeeded" || event.type === "refund.failed") {
      const { data: refund } = await db.from("refunds").select("id").eq("provider_refund_id", event.providerRefundId ?? "").maybeSingle();
      if (refund) {
        const { error } = await db.rpc("rb_complete_refund", { p_refund_id: refund.id, p_succeeded: event.type === "refund.succeeded", p_error: event.reason ?? null });
        if (error) throw error;
      }
      await markProcessed(refund ? undefined : "refund not found");
      return { status: 200, body: { received: true, result: event.type } };
    }

    if (event.type === "chargeback.opened") {
      await db.from("orders").update({ requires_attention: true, attention_reason: `Chargeback opened: ${event.reason ?? ""}` }).eq("id", payment.order_id);
      await db.from("order_events").insert({ order_id: payment.order_id, type: "payment", message: `Chargeback opened ${event.reason ?? ""}`, actor_label: providerId });
      await markProcessed();
      return { status: 200, body: { received: true, result: "chargeback" } };
    }

    await markProcessed("unhandled event type");
    return { status: 200, body: { received: true, result: "ignored" } };
  } catch (e) {
    await markProcessed(e instanceof Error ? e.message : String(e));
    await logError("payments.webhook.apply", e, { providerId, eventId: event.eventId });
    return { status: 500, body: { received: false, error: "processing" } };
  }
}
