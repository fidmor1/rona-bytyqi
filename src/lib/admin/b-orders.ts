import "server-only";
import { cleanSearch } from "@/lib/admin/b-common";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "@/lib/types";

export interface OrderFilters {
  q: string;
  status: string;
  payment: string;
  method: string;
  fulfilment: string;
  country: string;
  attention: boolean;
  from: string;
  to: string;
  sort: string;
  page: number;
}

export const ORDER_SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: "created_at", ascending: false, label: "Newest first" },
  oldest: { column: "created_at", ascending: true, label: "Oldest first" },
  total_desc: { column: "total_eur_cents", ascending: false, label: "Highest value" },
  total_asc: { column: "total_eur_cents", ascending: true, label: "Lowest value" },
  dispatch: { column: "estimated_dispatch_to", ascending: true, label: "Dispatch date" },
};

export const PAGE_SIZE = 25;

export function parseOrderFilters(sp: Record<string, string | string[] | undefined>): OrderFilters {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const date = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  return {
    q: cleanSearch(one("q")),
    status: (ORDER_STATUSES as string[]).includes(one("status")) ? one("status") : "",
    payment: (PAYMENT_STATUSES as string[]).includes(one("payment")) ? one("payment") : "",
    method: /^[a-z_]{2,40}$/.test(one("method")) ? one("method") : "",
    fulfilment: ["made_to_order", "ready_to_ship"].includes(one("fulfilment")) ? one("fulfilment") : "",
    country: /^[A-Z]{2}$/.test(one("country").toUpperCase()) ? one("country").toUpperCase() : "",
    attention: one("attention") === "1",
    from: date(one("from")),
    to: date(one("to")),
    sort: ORDER_SORTS[one("sort")] ? one("sort") : "newest",
    page: Math.max(1, Number.parseInt(one("page") || "1", 10) || 1),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** Applies the filters to an orders query (shared by the list page and the CSV export). */
/**
 * Returns the filtered builder wrapped in an object: a Supabase query builder
 * is a thenable, so returning it bare from an async function would execute it.
 */
export async function applyOrderFilters(db: Db, query: Db, f: OrderFilters): Promise<{ query: Db }> {
  let q = query;
  // Strip PostgREST filter syntax characters so search text cannot alter the .or() expression.
  const term = (f.q ?? "").replace(/[,()*%\\:"']/g, " ").trim();
  if (term) {
    const { data: shipped } = await db.from("shipments").select("order_id").ilike("tracking_number", `%${term}%`).limit(50);
    const ids = (shipped ?? []).map((s: { order_id: string }) => s.order_id);
    const parts = [`order_number.ilike.%${term}%`, `email.ilike.%${term}%`, `full_name.ilike.%${term}%`, `phone.ilike.%${term}%`];
    if (ids.length) parts.push(`id.in.(${ids.join(",")})`);
    q = q.or(parts.join(","));
  }
  if (f.status) q = q.eq("status", f.status);
  if (f.payment) q = q.eq("payment_status", f.payment);
  if (f.method) q = q.eq("payment_method", f.method);
  if (f.fulfilment === "made_to_order") q = q.eq("has_made_to_order", true);
  if (f.fulfilment === "ready_to_ship") q = q.eq("has_made_to_order", false);
  if (f.country) q = q.eq("shipping_address->>country", f.country);
  if (f.attention) q = q.eq("requires_attention", true);
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00Z`);
  if (f.to) q = q.lte("created_at", `${f.to}T23:59:59Z`);
  const s = ORDER_SORTS[f.sort];
  return { query: q.order(s.column, { ascending: s.ascending, nullsFirst: false }) };
}

export function filtersToQuery(f: OrderFilters, overrides: Partial<Record<keyof OrderFilters, string | number>> = {}): string {
  const p = new URLSearchParams();
  const merged = { ...f, ...overrides } as Record<string, unknown>;
  for (const [k, v] of Object.entries(merged)) {
    if (k === "attention") { if (v === true || v === "1") p.set(k, "1"); continue; }
    if (k === "page" && Number(v) <= 1) continue;
    if (k === "sort" && v === "newest") continue;
    if (v !== "" && v != null && v !== false) p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
