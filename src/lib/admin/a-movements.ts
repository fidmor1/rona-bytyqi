import "server-only";
import { createClient } from "@/lib/supabase/server";

export const REASON_LABELS: Record<string, string> = {
  initial_stock: "Opening stock", stock_received: "Received", manual_adjustment: "Correction", stock_count_correction: "Stock count",
  reservation: "Reserved (order)", reservation_released: "Reservation released", sale: "Sold", return_restocked: "Return restocked",
  cancellation_restocked: "Cancelled order restocked", damaged: "Damaged", damaged_written_off: "Damaged written off", transfer: "Transfer",
};

export interface MovementFilters { q?: string; reason?: string; from?: string; to?: string }

export async function loadMovements(f: MovementFilters, limit = 300) {
  const db = await createClient();
  let query = db.from("inventory_movements")
    .select("id, created_at, reason, on_hand_change, reserved_change, on_hand_after, reserved_after, reference_type, note, actor_label, product_variants!inner(sku, size, color, products(name))")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (f.reason && REASON_LABELS[f.reason]) query = query.eq("reason", f.reason);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) query = query.gte("created_at", `${f.from}T00:00:00Z`);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) query = query.lte("created_at", `${f.to}T23:59:59Z`);
  const q = f.q?.trim().replace(/[%,()*]/g, "");
  if (q) query = query.ilike("product_variants.sku", `%${q}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((m) => {
    const v = (Array.isArray(m.product_variants) ? m.product_variants[0] : m.product_variants) as { sku: string; size: string; color: string; products: { name: Record<string, string> } | { name: Record<string, string> }[] };
    const p = Array.isArray(v.products) ? v.products[0] : v.products;
    return {
      id: m.id as number, at: m.created_at as string, reason: m.reason as string, onHandChange: m.on_hand_change as number,
      reservedChange: m.reserved_change as number, onHandAfter: m.on_hand_after as number, reservedAfter: m.reserved_after as number,
      note: (m.note as string | null) ?? "", actor: (m.actor_label as string | null) ?? "", sku: v.sku, size: v.size, color: v.color,
      product: p?.name?.en ?? "",
    };
  });
}
