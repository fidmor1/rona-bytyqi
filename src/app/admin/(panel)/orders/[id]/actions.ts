"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { audit, logError } from "@/lib/server/log";
import { bool, friendlyDbError, optInt, optStr, parseMoney, str, type ActionState } from "@/lib/admin/b-common";
import { getAdapter } from "@/lib/payments/registry";
import { CARRIERS, trackingUrlFor } from "@/lib/shipping/carriers";
import { ORDER_STATUSES } from "@/lib/types";

const uuid = z.string().uuid();

function done(orderId: string, message: string): ActionState {
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
  return { ok: true, message };
}

export async function updateOrderStatus(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const parsed = z.object({
    orderId: uuid,
    status: z.enum(ORDER_STATUSES as [string, ...string[]]),
    note: z.string().max(500),
  }).safeParse({ orderId: str(form, "orderId"), status: str(form, "status"), note: str(form, "note") });
  if (!parsed.success) return { ok: false, error: "Please choose a valid status." };
  if (parsed.data.status === "cancelled") return { ok: false, error: "Use “Cancel order” to cancel, so stock and capacity are released correctly." };
  const { error } = await createServiceClient().rpc("rb_set_order_status", {
    p_order_id: parsed.data.orderId, p_status: parsed.data.status, p_note: parsed.data.note || null,
    p_actor: session.userId, p_actor_label: session.email, p_notify: bool(form, "notify"),
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return done(parsed.data.orderId, "Status updated.");
}

export async function cancelOrder(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const orderId = str(form, "orderId");
  const reason = str(form, "reason");
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Invalid order." };
  if (reason.length < 3) return { ok: false, error: "Please give a short reason (shown to the customer)." };
  const { error } = await createServiceClient().rpc("rb_cancel_order", {
    p_order_id: orderId, p_reason: reason.slice(0, 300), p_actor: session.userId, p_actor_label: session.email, p_notify: bool(form, "notify"),
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "order.cancel", entity: "orders", entityId: orderId, after: { reason } });
  return done(orderId, "Order cancelled. Reserved stock and production capacity were released.");
}

export async function addOrderNote(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const orderId = str(form, "orderId");
  const note = str(form, "note");
  if (!uuid.safeParse(orderId).success || note.length < 1 || note.length > 2000) return { ok: false, error: "Please write a note (max 2000 characters)." };
  const db = await createClient();
  const { error } = await db.from("order_events").insert({
    order_id: orderId, type: "note", message: note, is_customer_visible: false, actor_id: session.userId, actor_label: session.email,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return done(orderId, "Note added.");
}

const shipmentSchema = z.object({
  orderId: uuid,
  carrier: z.enum(CARRIERS.map((c) => c.id) as [string, ...string[]]),
  service: z.string().max(80),
  trackingNumber: z.string().min(3, "Enter the tracking number").max(80),
  trackingUrl: z.string().url().max(500).or(z.literal("")),
  incoterm: z.enum(["DAP", "DDP"]),
});

export async function addShipment(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const parsed = shipmentSchema.safeParse({
    orderId: str(form, "orderId"), carrier: str(form, "carrier"), service: str(form, "service"),
    trackingNumber: str(form, "trackingNumber"), trackingUrl: str(form, "trackingUrl"), incoterm: str(form, "incoterm") || "DAP",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the shipment details." };
  const d = parsed.data;
  const weight = optInt(form, "weightGrams");
  const dims = ["lengthCm", "widthCm", "heightCm"].map((k) => {
    const v = str(form, k);
    return v === "" ? null : Number(v.replace(",", "."));
  });
  if (Number.isNaN(weight) || dims.some((n) => n != null && (!Number.isFinite(n) || n <= 0))) return { ok: false, error: "Weight and dimensions must be positive numbers." };

  const db = createServiceClient();
  const { data: order } = await db.from("orders").select("id, status, payment_status").eq("id", d.orderId).single();
  if (!order) return { ok: false, error: "Order not found." };
  if (!["paid", "partially_refunded"].includes(order.payment_status)) return { ok: false, error: "This order has not been paid yet, so it cannot be shipped." };
  if (order.status === "cancelled") return { ok: false, error: "This order is cancelled." };

  const markShipped = bool(form, "markShipped");
  const { data: shipment, error } = await db.from("shipments").insert({
    order_id: d.orderId, carrier: d.carrier, service: d.service || null, tracking_number: d.trackingNumber,
    tracking_url: d.trackingUrl || null, status: markShipped ? "in_transit" : "label_created",
    weight_grams: weight, length_cm: dims[0], width_cm: dims[1], height_cm: dims[2], incoterm: d.incoterm,
    shipped_at: markShipped ? new Date().toISOString() : null, created_by: session.userId,
  }).select("id").single();
  if (error) return { ok: false, error: friendlyDbError(error) };
  await db.from("shipment_events").insert({ shipment_id: shipment.id, status: markShipped ? "in_transit" : "label_created", description: "Shipment created", source: "manual" });
  await db.from("orders").update({ tracking_summary: `${d.carrier.toUpperCase()} ${d.trackingNumber}` }).eq("id", d.orderId);
  await db.from("order_events").insert({
    order_id: d.orderId, type: "shipment", message: `Shipment ${d.carrier.toUpperCase()} ${d.trackingNumber} added`,
    is_customer_visible: false, actor_id: session.userId, actor_label: session.email,
  });

  if (markShipped && order.status !== "shipped") {
    const { error: sErr } = await db.rpc("rb_set_order_status", {
      p_order_id: d.orderId, p_status: "shipped",
      p_note: `Dispatched with ${d.carrier.toUpperCase()} · ${d.trackingNumber}`,
      p_actor: session.userId, p_actor_label: session.email, p_notify: bool(form, "notify"),
    });
    if (sErr) return { ok: false, error: `Shipment saved, but the order status could not be changed: ${friendlyDbError(sErr)}` };
  }
  const link = trackingUrlFor(d.carrier, d.trackingNumber, d.trackingUrl || null);
  return done(d.orderId, markShipped ? `Marked as shipped${bool(form, "notify") ? " and the customer was notified" : ""}.${link ? "" : " (No public tracking link for this carrier.)"}` : "Shipment saved.");
}

export async function updateShipmentStatus(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const parsed = z.object({
    shipmentId: uuid,
    orderId: uuid,
    status: z.enum(["pending", "label_created", "in_transit", "out_for_delivery", "delivered", "exception", "returned_to_sender"]),
    description: z.string().max(300),
  }).safeParse({ shipmentId: str(form, "shipmentId"), orderId: str(form, "orderId"), status: str(form, "status"), description: str(form, "description") });
  if (!parsed.success) return { ok: false, error: "Please choose a valid shipment status." };
  const d = parsed.data;
  const db = createServiceClient();
  const patch: Record<string, unknown> = { status: d.status };
  if (d.status === "delivered") patch.delivered_at = new Date().toISOString();
  if (d.status === "in_transit") patch.shipped_at = new Date().toISOString();
  const { error } = await db.from("shipments").update(patch).eq("id", d.shipmentId).eq("order_id", d.orderId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await db.from("shipment_events").insert({ shipment_id: d.shipmentId, status: d.status, description: d.description || null, source: "manual" });

  if (d.status === "delivered") {
    const { data: o } = await db.from("orders").select("status").eq("id", d.orderId).single();
    if (o && o.status === "shipped") {
      const { error: sErr } = await db.rpc("rb_set_order_status", {
        p_order_id: d.orderId, p_status: "delivered", p_note: d.description || "Delivered",
        p_actor: session.userId, p_actor_label: session.email, p_notify: bool(form, "notify"),
      });
      if (sErr) return { ok: false, error: friendlyDbError(sErr) };
    }
  }
  return done(d.orderId, "Shipment updated.");
}

export async function refundOrder(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("payments");
  const orderId = str(form, "orderId");
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Invalid order." };
  const amount = parseMoney(str(form, "amount"));
  const reason = str(form, "reason");
  const mode = str(form, "mode") === "provider" ? "provider" : "manual";
  const externalRef = optStr(form, "externalReference");
  if (amount == null || Number.isNaN(amount) || amount <= 0) return { ok: false, error: "Enter the refund amount, e.g. 120.00" };
  if (reason.length < 3) return { ok: false, error: "Please give a reason for the refund." };

  const db = createServiceClient();
  const { data: order } = await db.from("orders").select("id, total_cents, refunded_cents, currency, payment_status").eq("id", orderId).single();
  if (!order) return { ok: false, error: "Order not found." };
  if (!["paid", "partially_refunded"].includes(order.payment_status)) return { ok: false, error: "Only paid orders can be refunded." };
  const refundable = order.total_cents - order.refunded_cents;
  if (amount > refundable) return { ok: false, error: `You can refund at most ${(refundable / 100).toFixed(2)} ${order.currency}.` };

  let providerRefundId: string | null = null;
  let status: "pending" | "succeeded" = "succeeded";
  if (mode === "provider") {
    const { data: payment } = await db.from("payments").select("id, provider, provider_payment_id, method_code")
      .eq("order_id", orderId).in("status", ["paid", "partially_refunded"]).order("paid_at").limit(1).maybeSingle();
    if (!payment?.provider_payment_id) return { ok: false, error: "No card transaction found for this order. Record the refund as a manual refund instead." };
    let adapter;
    try {
      adapter = getAdapter(payment.provider);
    } catch {
      adapter = null;
    }
    if (!adapter?.refund) return { ok: false, error: "This payment provider does not support automatic refunds. Refund in the provider's portal, then record it as manual." };
    try {
      const r = await adapter.refund({ paymentId: payment.id, providerPaymentId: payment.provider_payment_id, amountCents: amount, currency: order.currency, reason });
      if (r.status === "failed") return { ok: false, error: `The payment provider refused the refund${r.message ? `: ${r.message}` : "."}` };
      providerRefundId = r.providerRefundId;
      status = r.status === "succeeded" ? "succeeded" : "pending";
    } catch (e) {
      await logError("admin.refund.provider", e, { orderId });
      return { ok: false, error: "Automatic card refunds are not available yet for this bank integration. Refund in the bank's merchant portal, then record it here as a manual refund with the bank's reference." };
    }
  } else if (!externalRef) {
    return { ok: false, error: "For a manual refund, enter the reference of the transfer you sent back (bank / Western Union / MoneyGram / Ria)." };
  }

  const { data, error } = await db.rpc("rb_record_refund", {
    p_order_id: orderId, p_amount: amount, p_reason: reason.slice(0, 500), p_method: mode, p_status: status,
    p_provider_refund_id: providerRefundId, p_external_reference: externalRef, p_return_id: null,
    p_actor: session.userId, p_actor_label: session.email,
  });
  if (error) {
    if (mode === "provider") await logError("admin.refund.record_after_provider", error, { orderId, providerRefundId, amount });
    return { ok: false, error: friendlyDbError(error) };
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "order.refund", entity: "orders", entityId: orderId, after: { amount, mode, status, data } });
  return done(orderId, status === "succeeded" ? "Refund recorded and credit note issued. The customer will be e-mailed." : "Refund requested from the provider. It will complete when the provider confirms.");
}

export async function clearAttention(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const orderId = str(form, "orderId");
  const note = str(form, "note");
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Invalid order." };
  if (note.length < 3) return { ok: false, error: "Describe how the issue was resolved." };
  const db = createServiceClient();
  const { error } = await db.from("orders").update({ requires_attention: false, attention_reason: null }).eq("id", orderId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await db.from("order_events").insert({ order_id: orderId, type: "note", message: `Attention resolved: ${note}`, actor_id: session.userId, actor_label: session.email });
  return done(orderId, "Marked as resolved.");
}

export async function resendOrderEmail(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("orders");
  const orderId = str(form, "orderId");
  const template = str(form, "template");
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Invalid order." };
  if (!["order_confirmation", "payment_confirmed", "order_shipped", "production_started", "order_delivered"].includes(template)) {
    return { ok: false, error: "Choose an e-mail to send." };
  }
  const db = createServiceClient();
  const { data: o } = await db.from("orders").select("email, locale").eq("id", orderId).single();
  if (!o) return { ok: false, error: "Order not found." };
  const { error } = await db.rpc("rb_enqueue_email", {
    p_to: o.email, p_template: template, p_locale: o.locale, p_vars: {}, p_order: orderId,
    p_dedupe: `order:${orderId}:${template}:resend:${Date.now()}`,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  await db.from("order_events").insert({ order_id: orderId, type: "email", message: `E-mail queued manually: ${template}`, actor_id: session.userId, actor_label: session.email });
  return done(orderId, "E-mail queued. It is sent within a few minutes (if the template is enabled).");
}
