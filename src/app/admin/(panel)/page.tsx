import Link from "next/link";
import clsx from "clsx";
import { canAccess, requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { launchChecklist } from "@/lib/admin/a-checklist";
import { fmtDay, isoWeekNumber, STUDIO_TZ, studioToday } from "@/lib/admin/a-dates";
import { Card, EmptyState, Money, Notice, PageHeader, Stat, StatusBadge, ui } from "@/components/admin/ui";

export const metadata = { title: "Dashboard" };

const RANGES = { today: "Today", "7d": "7 days", "30d": "30 days", "90d": "90 days" } as const;
type Range = keyof typeof RANGES;

interface Metrics {
  revenue_eur_cents: number; orders_paid: number; average_order_eur_cents: number; units_sold: number; orders_today: number;
  pending_payment: number; to_fulfil: number; ready_to_ship: number; needs_attention: number; transfers_to_verify: number;
  returns_open: number; production_open: number;
  best_sellers: { name: string; units: number; revenue_eur_cents: number }[];
  best_sizes: { size: string; units: number }[];
  production_by_week: { week_start: string; used_units: number; capacity_units: number }[];
  low_stock: { sku: string; name: string; size: string; color: string; available: number }[];
}

/** UTC instant of 00:00 studio time on the given ISO day. */
function studioMidnight(iso: string): Date {
  const guess = new Date(`${iso}T00:00:00Z`);
  const off = new Intl.DateTimeFormat("en-US", { timeZone: STUDIO_TZ, timeZoneName: "shortOffset" }).formatToParts(guess).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = off.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const mins = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  return new Date(guess.getTime() - mins * 60000);
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const session = await requireAdmin("dashboard");
  const sp = await searchParams;
  const range: Range = sp.range && sp.range in RANGES ? (sp.range as Range) : "30d";
  const days = { today: 0, "7d": 6, "30d": 29, "90d": 89 }[range];
  const fromDay = new Date(Date.parse(studioToday()) - days * 86400000).toISOString().slice(0, 10);
  const from = studioMidnight(fromDay);
  const to = new Date();

  const db = await createClient();
  const can = (a: string) => canAccess(session.role, a);
  const [metricsRes, attention, shipments, checklist] = await Promise.all([
    db.rpc("rb_dashboard_metrics", { p_from: from.toISOString(), p_to: to.toISOString() }),
    can("orders") ? db.from("orders").select("id, order_number, full_name, status, attention_reason, created_at").eq("requires_attention", true).order("created_at", { ascending: false }).limit(8) : Promise.resolve({ data: null }),
    can("orders") ? db.from("orders").select("id, order_number, full_name, total_cents, currency, shipping_address, updated_at").eq("status", "ready_for_dispatch").order("updated_at").limit(8) : Promise.resolve({ data: null }),
    session.role === "super_admin" ? launchChecklist() : Promise.resolve(null),
  ]);
  const m = metricsRes.data as Metrics | null;
  const done = checklist?.filter((c) => c.ok).length ?? 0;

  return (
    <>
      <PageHeader title={`Welcome${session.fullName ? `, ${session.fullName.split(" ")[0]}` : ""}`} description="What needs doing today, and how the shop is performing."
        actions={
          <nav className="flex rounded-sm border border-line bg-white p-0.5 text-sm">
            {(Object.keys(RANGES) as Range[]).map((r) => (
              <Link key={r} href={`/admin?range=${r}`} className={clsx("rounded-sm px-3 py-1.5", range === r ? "bg-ink text-ivory" : "text-stone hover:text-ink")}>{RANGES[r]}</Link>
            ))}
          </nav>
        } />

      {metricsRes.error && <div className="mb-6"><Notice tone="danger">Could not load the figures: {metricsRes.error.message}</Notice></div>}

      {checklist && done < checklist.length && (
        <div className="mb-8">
          <Card title={`Launch checklist · ${done} of ${checklist.length} ready`}>
            <p className="mb-4 text-sm text-stone">These are checked against your real settings. Customers can only buy smoothly when everything is green.</p>
            <ul className="divide-y divide-line">
              {checklist.map((c) => (
                <li key={c.key} className="flex items-start gap-3 py-2.5 text-sm">
                  <span className={clsx("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px]", c.ok ? "bg-[#e3ebdf] text-success" : "bg-[#f6e7c8] text-gold-deep")}>{c.ok ? "✓" : "!"}</span>
                  <div className="min-w-0 flex-1"><div className={clsx(!c.ok && "font-medium")}>{c.label}</div><div className="text-xs text-stone">{c.detail}</div></div>
                  {!c.ok && c.href && <Link href={c.href} className="shrink-0 text-xs uppercase tracking-[0.12em] text-gold-deep hover:text-ink">Fix →</Link>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {m && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Revenue · ${RANGES[range]}`} value={<Money cents={m.revenue_eur_cents} />} hint="Paid orders, after refunds" />
            <Stat label="Paid orders" value={m.orders_paid} hint={`${m.orders_today} new order${m.orders_today === 1 ? "" : "s"} today`} />
            <Stat label="Average order" value={<Money cents={m.average_order_eur_cents} />} />
            <Stat label="Pieces sold" value={m.units_sold} />
          </div>

          <h2 className="mb-3 mt-10 text-[11px] font-medium uppercase tracking-[0.16em] text-charcoal">To do</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Transfers to verify" value={m.transfers_to_verify} tone={m.transfers_to_verify ? "warn" : undefined} href={can("payments") ? "/admin/payments?status=processing" : undefined} />
            <Stat label="Awaiting payment" value={m.pending_payment} href={can("orders") ? "/admin/orders?status=awaiting_payment" : undefined} />
            <Stat label="Needs attention" value={m.needs_attention} tone={m.needs_attention ? "warn" : undefined} href={can("orders") ? "/admin/orders?attention=1" : undefined} />
            <Stat label="In production" value={m.production_open} href={can("production") ? "/admin/production" : undefined} />
            <Stat label="Ready to ship" value={m.ready_to_ship} tone={m.ready_to_ship ? "warn" : undefined} href={can("orders") ? "/admin/orders?status=ready_for_dispatch" : undefined} />
            <Stat label="Open returns" value={m.returns_open} href={can("returns") ? "/admin/returns" : undefined} />
          </div>

          <div className="mt-8 grid gap-6 xl:grid-cols-2">
            {attention.data && (
              <Card title="Orders needing attention" actions={<Link href="/admin/orders?attention=1" className="text-xs text-stone hover:text-ink">All →</Link>}>
                {attention.data.length === 0 ? <p className="text-sm text-stone">Nothing needs attention.</p> : (
                  <ul className="divide-y divide-line">
                    {attention.data.map((o) => (
                      <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                        <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs underline-offset-2 hover:underline">{o.order_number}</Link>
                        <span className="min-w-0 flex-1 truncate">{o.full_name}<span className="block truncate text-xs text-danger">{o.attention_reason}</span></span>
                        <StatusBadge status={o.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
            {shipments.data && (
              <Card title="Waiting to be shipped" actions={<Link href="/admin/orders?status=ready_for_dispatch" className="text-xs text-stone hover:text-ink">All →</Link>}>
                {shipments.data.length === 0 ? <p className="text-sm text-stone">Nothing waiting to be shipped.</p> : (
                  <ul className="divide-y divide-line">
                    {shipments.data.map((o) => (
                      <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                        <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs underline-offset-2 hover:underline">{o.order_number}</Link>
                        <span className="min-w-0 flex-1 truncate">{o.full_name} <span className="text-xs text-stone">→ {(o.shipping_address as { country?: string } | null)?.country}</span></span>
                        <Money cents={o.total_cents} currency={o.currency} />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}

            <Card title="Production — next weeks" actions={can("production") ? <Link href="/admin/production/capacity" className="text-xs text-stone hover:text-ink">Planner →</Link> : undefined}>
              {m.production_by_week.length === 0 ? <p className="text-sm text-stone">No made-to-order pieces booked.</p> : (
                <ul className="space-y-2.5">
                  {m.production_by_week.map((w) => {
                    const pct = w.capacity_units > 0 ? Math.min(100, Math.round((w.used_units / w.capacity_units) * 100)) : w.used_units ? 100 : 0;
                    return (
                      <li key={w.week_start} className="grid grid-cols-[110px_1fr_70px] items-center gap-3 text-sm">
                        <span className="text-xs text-stone">Wk {isoWeekNumber(w.week_start)} · {fmtDay(w.week_start)}</span>
                        <div className="h-2 overflow-hidden rounded-full bg-line"><div className={clsx("h-full", pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-gold" : "bg-ink")} style={{ width: `${pct}%` }} /></div>
                        <span className="text-right text-xs tabular-nums">{w.used_units} / {w.capacity_units}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card title="Low stock (ready to ship)" actions={can("inventory") ? <Link href="/admin/inventory?filter=low" className="text-xs text-stone hover:text-ink">Inventory →</Link> : undefined}>
              {m.low_stock.length === 0 ? <p className="text-sm text-stone">All ready-to-ship items are in stock.</p> : (
                <table className={ui.table}>
                  <tbody>
                    {m.low_stock.slice(0, 10).map((s) => (
                      <tr key={s.sku}>
                        <td className="py-1.5 pr-3">{s.name}<span className="ml-2 text-xs text-stone">{s.size} · {s.color}</span></td>
                        <td className={clsx("py-1.5 text-right tabular-nums", s.available <= 0 ? "text-danger" : "text-gold-deep")}>{s.available <= 0 ? "Sold out" : `${s.available} left`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card title={`Best sellers · ${RANGES[range]}`}>
              {m.best_sellers.length === 0 ? <p className="text-sm text-stone">No sales in this period.</p> : (
                <table className={ui.table}>
                  <tbody>
                    {m.best_sellers.map((b, i) => (
                      <tr key={b.name}>
                        <td className="w-6 py-1.5 text-xs text-stone">{i + 1}</td>
                        <td className="py-1.5">{b.name}</td>
                        <td className="py-1.5 text-right text-xs text-stone tabular-nums">{b.units} pcs</td>
                        <td className="py-1.5 pl-3 text-right tabular-nums"><Money cents={b.revenue_eur_cents} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card title={`Sizes sold · ${RANGES[range]}`}>
              {m.best_sizes.length === 0 ? <p className="text-sm text-stone">No sales in this period.</p> : (
                <ul className="space-y-2">
                  {m.best_sizes.map((s) => {
                    const max = Math.max(...m.best_sizes.map((x) => x.units));
                    return (
                      <li key={s.size} className="grid grid-cols-[48px_1fr_40px] items-center gap-3 text-sm">
                        <span className="font-medium">{s.size}</span>
                        <div className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-gold" style={{ width: `${Math.round((s.units / max) * 100)}%` }} /></div>
                        <span className="text-right text-xs tabular-nums">{s.units}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
      {!m && !metricsRes.error && <EmptyState title="No data yet" />}
      {checklist && done === checklist.length && <p className="mt-10 text-xs text-success">✓ Launch checklist complete.</p>}
    </>
  );
}
