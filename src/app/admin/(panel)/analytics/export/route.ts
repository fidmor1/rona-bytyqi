import { requireAdmin, canAccess } from "@/lib/auth/admin";
import { audit } from "@/lib/server/log";
import { csvResponse, toCsv } from "@/lib/admin/b-csv";
import { dailySeries, loadAnalytics, parseRange } from "@/lib/admin/b-analytics";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await requireAdmin("analytics");
  const url = new URL(req.url);
  const range = parseRange({ from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined });
  const { metrics: m, carts } = await loadAnalytics(range, canAccess(session.role, "customers"));
  const e = (c: number | null | undefined) => (Number(c ?? 0) / 100).toFixed(2);

  const rows: (string | number | null)[][] = [];
  rows.push(["summary", "period", `${range.from} to ${range.to}`, ""]);
  rows.push(["summary", "revenue_eur_after_refunds", e(m?.revenue_eur_cents), ""]);
  rows.push(["summary", "paid_orders", m?.orders_paid ?? 0, ""]);
  rows.push(["summary", "average_order_eur", e(m?.average_order_eur_cents), ""]);
  rows.push(["summary", "pieces_sold", m?.units_sold ?? 0, ""]);
  if (carts) {
    rows.push(["abandoned_checkouts", "captured", carts.captured, e(carts.capturedValueEurCents)]);
    rows.push(["abandoned_checkouts", "recovered", carts.recovered, e(carts.recoveredValueEurCents)]);
  }
  for (const d of dailySeries(range, m?.daily ?? [])) rows.push(["daily", d.day, d.orders, e(d.revenue)]);
  for (const r of m?.revenue_by_country ?? []) rows.push(["country", r.country ?? "", r.orders, e(r.revenue_eur_cents)]);
  for (const r of m?.by_payment_method ?? []) rows.push(["payment_method", r.method ?? "", r.orders, e(r.revenue_eur_cents)]);
  for (const r of m?.best_sellers ?? []) rows.push(["dress", r.name, r.units, e(r.revenue_eur_cents)]);
  for (const r of m?.best_sizes ?? []) rows.push(["size", r.size, r.units, ""]);

  await audit({ actorId: session.userId, actorLabel: session.email, action: "analytics.export", entity: "analytics", after: { from: range.from, to: range.to } });
  return csvResponse(`rona-bytyqi-analytics-${range.from}-to-${range.to}.csv`, toCsv(["section", "item", "orders_or_units", "eur"], rows));
}
