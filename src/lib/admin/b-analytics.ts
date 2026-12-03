import "server-only";
import { createClient } from "@/lib/supabase/server";
import { localInputToIso } from "@/lib/admin/b-format";

export interface Range { from: string; to: string; fromIso: string; toIso: string; days: number }

const DAY = 86400000;
const isDay = (s: string | undefined) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)));
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Inclusive date range in shop time (Kosovo). Defaults to the last 30 days. */
export function parseRange(sp: { from?: string; to?: string; preset?: string }): Range {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date());
  let to = isDay(sp.to) ? sp.to! : today;
  let from = isDay(sp.from) ? sp.from! : addDays(to, -29);
  const preset = Number(sp.preset);
  if ([7, 30, 90, 365].includes(preset)) {
    to = today;
    from = addDays(today, -(preset - 1));
  }
  if (from > to) [from, to] = [to, from];
  // Cap at ~3 years to keep queries light.
  if (Date.parse(to) - Date.parse(from) > 1100 * DAY) from = addDays(to, -1100);
  const fromIso = localInputToIso(from) as string;
  const toIso = new Date(Date.parse(localInputToIso(addDays(to, 1)) as string) - 1).toISOString();
  return { from, to, fromIso, toIso, days: Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1 };
}

export interface Metrics {
  revenue_eur_cents: number;
  orders_paid: number;
  average_order_eur_cents: number;
  units_sold: number;
  best_sellers: { name: string; units: number; revenue_eur_cents: number }[];
  best_sizes: { size: string; units: number }[];
  revenue_by_country: { country: string | null; orders: number; revenue_eur_cents: number }[];
  by_payment_method: { method: string | null; orders: number; revenue_eur_cents: number }[];
  daily: { day: string; orders: number; revenue_eur_cents: number }[];
}

export interface Abandoned { captured: number; reminded: number; recovered: number; recoveredValueEurCents: number; capturedValueEurCents: number }

export async function loadAnalytics(range: Range, includeCarts: boolean): Promise<{ metrics: Metrics | null; carts: Abandoned | null; error: string | null }> {
  const db = await createClient();
  const [m, c] = await Promise.all([
    db.rpc("rb_dashboard_metrics", { p_from: range.fromIso, p_to: range.toIso }),
    includeCarts
      ? db.from("abandoned_carts").select("subtotal_eur_cents, reminder_sent_at, recovered_order_id").gte("created_at", range.fromIso).lte("created_at", range.toIso).limit(10000)
      : Promise.resolve({ data: null, error: null }),
  ]);
  const metrics = (m.data ?? null) as Metrics | null;
  let carts: Abandoned | null = null;
  if (includeCarts && c.data) {
    const rows = c.data as { subtotal_eur_cents: number; reminder_sent_at: string | null; recovered_order_id: string | null }[];
    carts = {
      captured: rows.length,
      reminded: rows.filter((r) => r.reminder_sent_at).length,
      recovered: rows.filter((r) => r.recovered_order_id).length,
      capturedValueEurCents: rows.reduce((s, r) => s + (r.subtotal_eur_cents ?? 0), 0),
      recoveredValueEurCents: rows.filter((r) => r.recovered_order_id).reduce((s, r) => s + (r.subtotal_eur_cents ?? 0), 0),
    };
  }
  return { metrics, carts, error: m.error ? "Could not load the figures. Please refresh." : null };
}

/** One entry per day in the range, zero-filled. */
export function dailySeries(range: Range, daily: Metrics["daily"]): { day: string; orders: number; revenue: number }[] {
  const map = new Map(daily.map((d) => [String(d.day).slice(0, 10), d]));
  const out: { day: string; orders: number; revenue: number }[] = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) {
    const d = map.get(day);
    out.push({ day, orders: Number(d?.orders ?? 0), revenue: Number(d?.revenue_eur_cents ?? 0) });
  }
  return out;
}

/** Group daily points into weeks or months when the range is long, so bars stay readable. */
export function bucketSeries(points: { day: string; orders: number; revenue: number }[]) {
  const size = points.length > 180 ? "month" : points.length > 62 ? "week" : "day";
  if (size === "day") return { size, points: points.map((p) => ({ label: p.day, orders: p.orders, revenue: p.revenue })) };
  const map = new Map<string, { label: string; orders: number; revenue: number }>();
  for (const p of points) {
    let key = p.day.slice(0, 7);
    if (size === "week") {
      const d = new Date(`${p.day}T00:00:00Z`);
      const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
      key = monday.toISOString().slice(0, 10);
    }
    const cur = map.get(key) ?? { label: key, orders: 0, revenue: 0 };
    cur.orders += p.orders;
    cur.revenue += p.revenue;
    map.set(key, cur);
  }
  return { size, points: [...map.values()] };
}
