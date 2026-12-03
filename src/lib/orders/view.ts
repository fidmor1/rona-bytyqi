import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";
import { verifyOrderAccessToken } from "@/lib/server/tokens";

/**
 * Loads an order for the storefront. Access is granted with a valid guest
 * token OR when the signed-in customer owns the order. Returns null otherwise
 * (callers must not reveal whether the order number exists).
 */
export async function loadOrderForViewer(orderNumber: string, token: string | null | undefined) {
  if (!/^[A-Z0-9-]{4,40}$/i.test(orderNumber)) return null;
  const db = createServiceClient();
  const { data: order } = await db.from("orders").select("*").eq("order_number", orderNumber).maybeSingle();
  if (!order) return null;
  let allowed = verifyOrderAccessToken(order.id, token);
  if (!allowed && order.customer_id) {
    const sb = await createClient();
    const { data: { user } } = await sb.auth.getUser();
    if (user) {
      const { data: c } = await db.from("customers").select("id").eq("user_id", user.id).maybeSingle();
      allowed = c?.id === order.customer_id;
    }
  }
  if (!allowed) return null;
  const [{ data: items }, { data: payments }, { data: shipments }, { data: method }, { data: events }] = await Promise.all([
    db.from("order_items").select("*").eq("order_id", order.id).order("created_at"),
    db.from("payments").select("id, method_code, status, amount_cents, currency, customer_reference, customer_reference_at, created_at, failure_reason").eq("order_id", order.id).order("created_at", { ascending: false }),
    db.from("shipments").select("carrier, service, tracking_number, tracking_url, status, shipped_at, delivered_at").eq("order_id", order.id).order("created_at", { ascending: false }),
    db.from("payment_methods").select("code, kind, display_name, instructions, is_enabled").eq("code", order.payment_method).maybeSingle(),
    db.from("order_events").select("type, to_status, message, created_at").eq("order_id", order.id).eq("is_customer_visible", true).order("created_at"),
  ]);
  return { order, items: items ?? [], payments: payments ?? [], shipments: shipments ?? [], method, events: events ?? [] };
}
