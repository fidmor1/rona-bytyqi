"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { audit } from "@/lib/server/log";
import { bool, friendlyDbError, parseMoney, str, type ActionState } from "@/lib/admin/b-common";

const uuid = z.string().uuid();

/** Confirms a money transfer AFTER the funds were verified in the provider's portal. */
export async function confirmTransfer(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("payments");
  const paymentId = str(form, "paymentId");
  if (!uuid.safeParse(paymentId).success) return { ok: false, error: "Invalid payment." };
  if (!bool(form, "fundsVerified")) return { ok: false, error: "Tick the box to confirm you checked the received funds in the provider's portal." };
  const amount = parseMoney(str(form, "receivedAmount"));
  const currency = str(form, "receivedCurrency").toUpperCase();
  const reference = str(form, "providerReference");
  if (amount == null || Number.isNaN(amount) || amount <= 0) return { ok: false, error: "Enter the amount actually received, e.g. 450.00" };
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "Enter the currency received (e.g. EUR)." };
  if (reference.length < 4) return { ok: false, error: "Enter the transfer reference / MTCN shown in the provider's portal." };

  const db = createServiceClient();
  const { data: p } = await db.from("payments").select("id, order_id, method_code, amount_cents, currency, status").eq("id", paymentId).single();
  if (!p) return { ok: false, error: "Payment not found." };
  const { data: m } = await db.from("payment_methods").select("kind").eq("code", p.method_code).single();
  if (m?.kind !== "manual_transfer") return { ok: false, error: "Card payments are confirmed automatically by the bank's notification, not manually." };

  const { data, error } = await db.rpc("rb_confirm_payment", {
    p_payment_id: paymentId, p_received_amount: amount, p_received_currency: currency,
    p_provider_payment_id: reference, p_source: "manual verification", p_actor: session.userId,
    p_actor_label: session.email, p_note: str(form, "note") || null,
  });
  if (error) {
    const msg = friendlyDbError(error);
    return { ok: false, error: /AMOUNT_MISMATCH|received/i.test(error.message ?? "") ? `${msg} If the customer paid less (e.g. fees deducted), ask them to send the difference — the order cannot be confirmed for a lower amount.` : msg };
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "payment.verify", entity: "payments", entityId: paymentId, after: { amount, currency, reference, result: data } });
  revalidatePath("/admin/payments");
  revalidatePath(`/admin/payments/${paymentId}`);
  revalidatePath(`/admin/orders/${p.order_id}`);
  const status = (data as { status?: string })?.status;
  return { ok: true, message: status === "already_paid" ? "This payment was already confirmed — nothing changed." : status === "duplicate_payment" ? "Recorded as a DUPLICATE payment: the order was already paid. Refund the duplicate." : "Payment confirmed. The order is now paid and the customer has been notified." };
}

export async function rejectPayment(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("payments");
  const paymentId = str(form, "paymentId");
  const reason = str(form, "reason");
  if (!uuid.safeParse(paymentId).success) return { ok: false, error: "Invalid payment." };
  if (reason.length < 3) return { ok: false, error: "Please give a reason (e.g. no funds received for this reference)." };
  const db = createServiceClient();
  const { data, error } = await db.rpc("rb_fail_payment", { p_payment_id: paymentId, p_reason: reason, p_status: "failed" });
  if (error) return { ok: false, error: friendlyDbError(error) };
  const { data: p } = await db.from("payments").select("order_id").eq("id", paymentId).single();
  if (p) {
    await db.from("order_events").insert({ order_id: p.order_id, type: "note", message: `Transfer reference rejected: ${reason}`, actor_id: session.userId, actor_label: session.email });
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "payment.reject", entity: "payments", entityId: paymentId, after: { reason, data } });
  revalidatePath("/admin/payments");
  revalidatePath(`/admin/payments/${paymentId}`);
  return { ok: true, message: "Marked as not received. If no payment arrives, the order is cancelled automatically when its reservation ends." };
}
