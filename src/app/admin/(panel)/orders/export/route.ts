import { type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { applyOrderFilters, parseOrderFilters } from "@/lib/admin/b-orders";
import { csvResponse, toCsv } from "@/lib/admin/b-csv";
import { audit } from "@/lib/server/log";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await requireAdmin("orders");
  const f = parseOrderFilters(Object.fromEntries(req.nextUrl.searchParams));
  const db = await createClient();
  const base = db.from("orders").select("*, order_items(sku, product_name, size, color, quantity, fulfilment_type)");
  const { query } = await applyOrderFilters(db, base, f);
  const { data, error } = await query.limit(5000);
  if (error) return new Response(`Export failed: ${error.message}`, { status: 500 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (data ?? []).map((o: any) => [
    o.order_number, o.created_at, o.status, o.payment_status, o.payment_method, o.full_name, o.email, o.phone,
    o.shipping_address?.country, o.shipping_address?.city, o.shipping_address?.postal_code, o.shipping_address?.line1, o.shipping_address?.line2,
    o.currency, (o.subtotal_cents / 100).toFixed(2), (o.discount_cents / 100).toFixed(2), (o.shipping_cents / 100).toFixed(2),
    (o.tax_cents / 100).toFixed(2), (o.duties_cents / 100).toFixed(2), (o.total_cents / 100).toFixed(2), (o.total_eur_cents / 100).toFixed(2),
    (o.refunded_cents / 100).toFixed(2), o.discount_code, o.shipping_method_name, o.incoterm, o.invoice_number,
    o.has_made_to_order ? "yes" : "no", o.estimated_dispatch_from, o.estimated_dispatch_to, o.paid_at, o.shipped_at,
    (o.order_items ?? []).map((i: { sku: string; size: string; color: string; quantity: number }) => `${i.quantity}x ${i.sku} (${i.size}/${i.color})`).join(" | "),
  ]);
  const csv = toCsv([
    "Order", "Created", "Status", "Payment status", "Payment method", "Customer", "E-mail", "Phone",
    "Country", "City", "Postal code", "Address 1", "Address 2",
    "Currency", "Subtotal", "Discount", "Shipping", "Tax", "Duties", "Total", "Total EUR", "Refunded", "Discount code",
    "Shipping method", "Incoterm", "Invoice", "Made to order", "Dispatch from", "Dispatch to", "Paid at", "Shipped at", "Items",
  ], rows);
  await audit({ actorId: session.userId, actorLabel: session.email, action: "orders.export", entity: "orders", after: { count: rows.length } });
  return csvResponse(`orders-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}
