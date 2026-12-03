"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, type AdminSession } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { audit, logError } from "@/lib/server/log";
import { enqueueEmail } from "@/lib/email/outbox";
import { getAdapter } from "@/lib/payments/registry";
import { friendlyDbError, optStr, parseMoney, str, type ActionState } from "@/lib/admin/b-common";
import { RETURN_STATUS_TEXT, RETURN_TRANSITIONS } from "@/components/admin/returns/labels";
import type { ReturnStatus } from "@/lib/types";

const uuid = z.string().uuid();

interface ReturnRow {
  id: string;
  return_number: string;
  status: ReturnStatus;
  email: string;
  order_id: string;
  admin_instructions: string | null;
  rejection_reason: string | null;
  orders: { order_number: string; full_name: string | null; locale: string | null; currency: string } | null;
}

async function loadReturn(id: string): Promise<ReturnRow | null> {
  if (!uuid.safeParse(id).success) return null;
  const db = await createClient();
  const { data } = await db
    .from("return_requests")
    .select("id, return_number, status, email, order_id, admin_instructions, rejection_reason, orders(order_number, full_name, locale, currency)")
    .eq("id", id)
    .maybeSingle();
  return (data as unknown as ReturnRow) ?? null;
}

function canMove(from: ReturnStatus, to: ReturnStatus) {
  return RETURN_TRANSITIONS[from]?.includes(to) ?? false;
}

async function notify(r: ReturnRow, status: ReturnStatus, instructions: string) {
  const locale = r.orders?.locale === "sq" ? "sq" : "en";
  await enqueueEmail({
    to: r.email,
    template: "return_update",
    locale,
    orderId: r.order_id,
    variables: {
      return_number: r.return_number,
      return_status: RETURN_STATUS_TEXT[locale][status],
      instructions,
      customer_name: r.orders?.full_name ?? "",
      order_number: r.orders?.order_number ?? "",
    },
    dedupeKey: `return:${r.id}:${status}`,
  });
}

async function setStatus(
  session: AdminSession,
  r: ReturnRow,
  to: ReturnStatus,
  patch: Record<string, unknown>,
  emailText: string,
  message: string,
): Promise<ActionState> {
  if (!canMove(r.status, to)) {
    return { ok: false, error: `A return that is “${r.status.replace("_", " ")}” cannot be moved to “${to.replace("_", " ")}”. Refresh the page.` };
  }
  const db = await createClient();
  // Guard against two people changing the same return at once.
  const { data, error } = await db.from("return_requests").update({ status: to, ...patch }).eq("id", r.id).eq("status", r.status).select("id");
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { ok: false, error: "Someone else changed this return just now. Refresh the page." };
  await createServiceClient().from("order_events").insert({
    order_id: r.order_id, type: "note", message: `Return ${r.return_number}: ${to.replace("_", " ")}`, actor_id: session.userId, actor_label: session.email,
  });
  await notify(r, to, emailText);
  await audit({ actorId: session.userId, actorLabel: session.email, action: `return.${to}`, entity: "return_requests", entityId: r.id, before: { status: r.status }, after: { status: to, ...patch } });
  revalidatePath(`/admin/returns/${r.id}`);
  revalidatePath("/admin/returns");
  return { ok: true, message };
}

export async function approveReturn(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const r = await loadReturn(str(form, "returnId"));
  if (!r) return { ok: false, error: "Return not found." };
  const instructions = str(form, "instructions");
  if (instructions.length < 10) return { ok: false, error: "Write the return instructions for the customer: address, how to pack, which courier, who pays postage." };
  return setStatus(session, r, "approved", { admin_instructions: instructions.slice(0, 4000), decided_at: new Date().toISOString(), decided_by: session.userId }, instructions, "Return approved. The customer has been e-mailed the instructions.");
}

export async function rejectReturn(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const r = await loadReturn(str(form, "returnId"));
  if (!r) return { ok: false, error: "Return not found." };
  const reason = str(form, "reason");
  if (reason.length < 10) return { ok: false, error: "Explain to the customer why the return cannot be accepted." };
  return setStatus(session, r, "rejected", { rejection_reason: reason.slice(0, 2000), decided_at: new Date().toISOString(), decided_by: session.userId }, reason, "Return rejected. The customer has been e-mailed the reason.");
}

export async function markInTransit(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const r = await loadReturn(str(form, "returnId"));
  if (!r) return { ok: false, error: "Return not found." };
  const tracking = str(form, "tracking");
  if (tracking.length < 4) return { ok: false, error: "Enter the tracking number of the parcel coming back." };
  return setStatus(session, r, "in_transit", { return_tracking: tracking.slice(0, 200) }, `Tracking: ${tracking}`, "Marked as on its way back.");
}

const CONDITIONS = ["as_new", "minor_defect", "damaged", "not_received"] as const;

export async function markReceived(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const r = await loadReturn(str(form, "returnId"));
  if (!r) return { ok: false, error: "Return not found." };
  if (!canMove(r.status, "received")) return { ok: false, error: "This return cannot be marked as received from its current status." };
  const db = await createClient();
  const { data: items } = await db.from("return_items").select("id, order_item_id").eq("return_id", r.id);
  const updates: { id: string; condition: string; orderItemId: string }[] = [];
  for (const it of items ?? []) {
    const c = str(form, `condition_${it.id}`);
    if (!CONDITIONS.includes(c as (typeof CONDITIONS)[number])) return { ok: false, error: "Choose the condition of every returned piece." };
    updates.push({ id: it.id, condition: c, orderItemId: it.order_item_id });
  }
  for (const u of updates) {
    const { error } = await db.from("return_items").update({ condition: u.condition }).eq("id", u.id);
    if (error) return { ok: false, error: friendlyDbError(error) };
  }
  const note = optStr(form, "note");
  const res = await setStatus(session, r, "received", note ? { internal_note: note.slice(0, 4000) } : {}, "", "Marked as received. You can now restock pieces in good condition and refund.");
  if (res.ok) {
    // Keep order_items.returned_quantity in line with returns that physically came back (idempotent recompute).
    const svc = createServiceClient();
    for (const u of updates) {
      const { data: all } = await svc
        .from("return_items")
        .select("quantity, condition, return_requests!inner(status)")
        .eq("order_item_id", u.orderItemId)
        .in("return_requests.status", ["received", "refunded", "closed"]);
      const qty = (all ?? []).filter((x) => x.condition !== "not_received").reduce((s, x) => s + (x.quantity as number), 0);
      const { error } = await svc.from("order_items").update({ returned_quantity: qty }).eq("id", u.orderItemId);
      if (error) await logError("admin.return.returned_quantity", error, { returnId: r.id });
    }
  }
  return res;
}

export async function restockItem(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const itemId = str(form, "returnItemId");
  const returnId = str(form, "returnId");
  if (!uuid.safeParse(itemId).success || !uuid.safeParse(returnId).success) return { ok: false, error: "Invalid item." };
  const { data, error } = await createServiceClient().rpc("rb_restock_return_item", { p_return_item_id: itemId, p_actor: session.userId, p_actor_label: session.email });
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "return.restock", entity: "return_items", entityId: itemId, after: data });
  revalidatePath(`/admin/returns/${returnId}`);
  return { ok: true, message: (data as { status?: string })?.status === "already_restocked" ? "This piece was already back in stock." : "Back in stock. Inventory has been updated." };
}

export async function markNotRestocked(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin("returns");
  const itemId = str(form, "returnItemId");
  const returnId = str(form, "returnId");
  if (!uuid.safeParse(itemId).success || !uuid.safeParse(returnId).success) return { ok: false, error: "Invalid item." };
  const db = await createClient();
  const { error } = await db.from("return_items").update({ restock: false }).eq("id", itemId).is("restocked_at", null);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/admin/returns/${returnId}`);
  return { ok: true, message: "Marked as not going back into stock." };
}

export async function refundReturn(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("payments");
  const r = await loadReturn(str(form, "returnId"));
  if (!r) return { ok: false, error: "Return not found." };
  if (!canMove(r.status, "refunded")) return { ok: false, error: "Mark the return as received (and check the pieces) before refunding." };
  const amount = parseMoney(str(form, "amount"));
  if (amount == null || Number.isNaN(amount) || amount <= 0) return { ok: false, error: "Enter the refund amount, e.g. 120.00" };
  const mode = str(form, "mode") === "provider" ? "provider" : "manual";
  const externalRef = optStr(form, "externalReference");
  const reason = `Return ${r.return_number}`;

  const db = createServiceClient();
  const { data: order } = await db.from("orders").select("id, total_cents, refunded_cents, currency, payment_status").eq("id", r.order_id).single();
  if (!order) return { ok: false, error: "Order not found." };
  if (!["paid", "partially_refunded"].includes(order.payment_status)) return { ok: false, error: "This order is not paid (or already fully refunded)." };
  const refundable = order.total_cents - order.refunded_cents;
  if (amount > refundable) return { ok: false, error: `You can refund at most ${(refundable / 100).toFixed(2)} ${order.currency} on this order.` };

  let providerRefundId: string | null = null;
  let status: "pending" | "succeeded" = "succeeded";
  if (mode === "provider") {
    const { data: payment } = await db.from("payments").select("id, provider, provider_payment_id")
      .eq("order_id", r.order_id).in("status", ["paid", "partially_refunded"]).order("paid_at").limit(1).maybeSingle();
    if (!payment?.provider_payment_id) return { ok: false, error: "No card transaction found for this order. Record the refund as a manual refund instead." };
    let adapter: ReturnType<typeof getAdapter> | null = null;
    try {
      adapter = getAdapter(payment.provider);
    } catch {
      adapter = null;
    }
    if (!adapter?.refund) return { ok: false, error: "This payment provider does not support automatic refunds. Refund in the provider's portal, then record it as manual." };
    try {
      const res = await adapter.refund({ paymentId: payment.id, providerPaymentId: payment.provider_payment_id, amountCents: amount, currency: order.currency, reason });
      if (res.status === "failed") return { ok: false, error: `The payment provider refused the refund${res.message ? `: ${res.message}` : "."}` };
      providerRefundId = res.providerRefundId;
      status = res.status === "succeeded" ? "succeeded" : "pending";
    } catch (e) {
      await logError("admin.return.refund.provider", e, { returnId: r.id });
      return { ok: false, error: "Automatic card refunds are not available yet for this bank integration. Refund in the bank's merchant portal, then record it here as a manual refund with the bank's reference." };
    }
  } else if (!externalRef) {
    return { ok: false, error: "For a manual refund, enter the reference of the transfer you sent back (bank / Western Union / MoneyGram / Ria)." };
  }

  const { data, error } = await db.rpc("rb_record_refund", {
    p_order_id: r.order_id, p_amount: amount, p_reason: reason, p_method: mode, p_status: status,
    p_provider_refund_id: providerRefundId, p_external_reference: externalRef, p_return_id: r.id,
    p_actor: session.userId, p_actor_label: session.email,
  });
  if (error) {
    if (mode === "provider") await logError("admin.return.refund.record_after_provider", error, { returnId: r.id, providerRefundId, amount });
    return { ok: false, error: friendlyDbError(error) };
  }
  if ((data as { status?: string })?.status === "duplicate") return { ok: false, error: "This refund was already recorded." };
  revalidatePath(`/admin/orders/${r.order_id}`);
  return setStatus(
    session, r, "refunded", { refund_amount_cents: amount },
    `${(amount / 100).toFixed(2)} ${order.currency}`,
    status === "succeeded" ? "Refund recorded, credit note issued and the customer e-mailed." : "Refund requested from the provider; it completes when the provider confirms.",
  );
}

export async function closeReturn(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const r = await loadReturn(str(form, "returnId"));
  if (!r) return { ok: false, error: "Return not found." };
  const note = optStr(form, "note");
  return setStatus(session, r, "closed", note ? { internal_note: note.slice(0, 4000) } : {}, note && form.get("shareNote") === "on" ? note : "", "Return closed.");
}

export async function saveReturnNote(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("returns");
  const id = str(form, "returnId");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid return." };
  const db = await createClient();
  const { error } = await db.from("return_requests").update({ internal_note: str(form, "note").slice(0, 4000) || null }).eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "return.note", entity: "return_requests", entityId: id });
  revalidatePath(`/admin/returns/${id}`);
  return { ok: true, message: "Note saved." };
}
