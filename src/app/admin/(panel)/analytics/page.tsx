import Link from "next/link";
import { requireAdmin, canAccess } from "@/lib/auth/admin";
import { Card, Notice, PageHeader, Stat, humanize, ui } from "@/components/admin/ui";
import { countryName, fmtDay, money2 } from "@/lib/admin/b-format";
import { bucketSeries, dailySeries, loadAnalytics, parseRange } from "@/lib/admin/b-analytics";
import { BarChart, ShareList } from "@/components/admin/analytics/bar-chart";

export const metadata = { title: "Analytics" };

const eur = (c: number) => money2(c, "EUR");
const eur0 = (c: number) => `${Math.round(c / 100).toLocaleString("en-GB")} EUR`;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireAdmin("analytics");
  const sp = await searchParams;
  const range = parseRange(sp);
  const showCarts = canAccess(session.role, "customers");
  const { metrics: m, carts, error } = await loadAnalytics(range, showCarts);
  const series = bucketSeries(dailySeries(range, m?.daily ?? []));
  const exportHref = `/admin/analytics/export?${new URLSearchParams({ from: range.from, to: range.to })}`;
  const presets = [7, 30, 90, 365];

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Analytics"
        description={<>Paid orders from {fmtDay(range.from)} to {fmtDay(range.to)} ({range.days} days). All amounts converted to EUR at each order&apos;s exchange rate.</>}
        actions={<a href={exportHref} className={ui.btnSecondary}>Export CSV</a>}
      />

      <form method="get" className="mb-8 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">From</span>
          <input type="date" name="from" defaultValue={range.from} className={ui.input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">To</span>
          <input type="date" name="to" defaultValue={range.to} className={ui.input} />
        </label>
        <button className={ui.btnSecondary}>Show</button>
        <span className="flex flex-wrap gap-2 text-xs">
          {presets.map((p) => (
            <Link key={p} href={`?preset=${p}`} className={`rounded-full border px-3 py-1.5 ${range.days === p ? "border-ink text-ink" : "border-line text-stone hover:border-ink"}`}>
              Last {p === 365 ? "12 months" : `${p} days`}
            </Link>
          ))}
        </span>
      </form>

      {error && <div className="mb-6"><Notice tone="danger">{error}</Notice></div>}

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue" value={eur(m?.revenue_eur_cents ?? 0)} hint="Paid orders, after refunds" />
        <Stat label="Paid orders" value={m?.orders_paid ?? 0} />
        <Stat label="Average order" value={eur(m?.average_order_eur_cents ?? 0)} />
        <Stat label="Pieces sold" value={m?.units_sold ?? 0} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Revenue per ${series.size}`} className="lg:col-span-2">
          <BarChart
            points={series.points.map((p) => ({ label: p.label, value: p.revenue, hint: `${p.orders} order${p.orders === 1 ? "" : "s"}` }))}
            format={eur0}
            caption={`Order value of paid orders per ${series.size} (EUR, before refunds)`}
          />
        </Card>
        <Card title={`Orders per ${series.size}`} className="lg:col-span-2">
          <BarChart points={series.points.map((p) => ({ label: p.label, value: p.orders }))} format={(v) => String(v)} caption={`Paid orders per ${series.size}`} />
        </Card>

        <Card title="Revenue by country">
          <ShareList
            rows={(m?.revenue_by_country ?? []).map((r) => ({ label: countryName(r.country), value: Number(r.revenue_eur_cents), sub: `${r.orders} orders` }))}
            format={eur0}
          />
        </Card>
        <Card title="Revenue by payment method">
          <ShareList
            rows={(m?.by_payment_method ?? []).map((r) => ({ label: humanize(r.method ?? "unknown"), value: Number(r.revenue_eur_cents), sub: `${r.orders} orders` }))}
            format={eur0}
          />
        </Card>
        <Card title="Best-selling dresses">
          <ShareList rows={(m?.best_sellers ?? []).map((r) => ({ label: r.name, value: Number(r.units), sub: eur0(Number(r.revenue_eur_cents)) }))} format={(v) => `${v} pcs`} />
        </Card>
        <Card title="Most ordered sizes">
          <ShareList rows={(m?.best_sizes ?? []).map((r) => ({ label: r.size, value: Number(r.units) }))} format={(v) => `${v} pcs`} />
        </Card>

        {showCarts && (
          <Card title="Abandoned checkouts" className="lg:col-span-2">
            {carts ? (
              <div className="grid gap-4 sm:grid-cols-4">
                <Stat label="Captured" value={carts.captured} hint={`${eur0(carts.capturedValueEurCents)} in baskets`} />
                <Stat label="Reminder sent" value={carts.reminded} />
                <Stat label="Recovered" value={carts.recovered} hint={`${eur0(carts.recoveredValueEurCents)} in baskets`} />
                <Stat label="Recovery rate" value={carts.captured ? `${Math.round((carts.recovered / carts.captured) * 100)}%` : "—"} />
              </div>
            ) : (
              <p className="text-sm text-stone">No data.</p>
            )}
            <p className="mt-3 text-xs text-stone">Captured when a customer enters their e-mail at checkout but does not finish (only if enabled in Settings → Checkout).</p>
          </Card>
        )}
      </div>
      <p className="mt-6 text-xs text-stone">Days are counted in UTC for the charts. Cancelled orders are excluded. For visitor numbers use Google Analytics (Settings → Analytics).</p>
    </div>
  );
}
