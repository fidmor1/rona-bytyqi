import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { DataTable, EmptyState, Money, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { applyOrderFilters, filtersToQuery, ORDER_SORTS, PAGE_SIZE, parseOrderFilters } from "@/lib/admin/b-orders";
import { countryName, fmtDateTime, fmtDay } from "@/lib/admin/b-format";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "@/lib/types";
import { humanize } from "@/components/admin/ui";

export const metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin("orders");
  const f = parseOrderFilters(await searchParams);
  const db = await createClient();

  const base = db.from("orders").select(
    "id, order_number, created_at, full_name, email, shipping_address, status, payment_status, payment_method, total_cents, currency, has_made_to_order, requires_attention, estimated_dispatch_to",
    { count: "exact" },
  );
  const { query } = await applyOrderFilters(db, base, f);
  const fromRow = (f.page - 1) * PAGE_SIZE;
  const [{ data: orders, count, error }, { data: methods }, { count: attentionCount }] = await Promise.all([
    query.range(fromRow, fromRow + PAGE_SIZE - 1),
    db.from("payment_methods").select("code, display_name").order("sort_order"),
    db.from("orders").select("id", { count: "exact", head: true }).eq("requires_attention", true),
  ]);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(f.q || f.status || f.payment || f.method || f.fulfilment || f.country || f.attention || f.from || f.to);

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Every order placed on the website. Click an order to update its status, add tracking, print documents or refund."
        actions={<a href={`/admin/orders/export${filtersToQuery(f, { page: 1 })}`} className={ui.btnSecondary}>Export CSV</a>}
      />

      {(attentionCount ?? 0) > 0 && !f.attention && (
        <Link href="/admin/orders?attention=1" className="mb-6 flex items-center justify-between rounded-sm border border-gold bg-[#fbf3e3] px-4 py-3 text-sm hover:border-ink">
          <span><strong>{attentionCount}</strong> order{attentionCount === 1 ? "" : "s"} need{attentionCount === 1 ? "s" : ""} your attention (duplicate payments, late payments, refunds due…)</span>
          <span className="text-xs uppercase tracking-[0.14em]">Review →</span>
        </Link>
      )}

      <form className="mb-6 grid gap-3 rounded-sm border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-6" method="get">
        <input name="q" defaultValue={f.q} placeholder="Order no., name, e-mail, phone, tracking" className={`${ui.input} lg:col-span-2`} />
        <select name="status" defaultValue={f.status} className={ui.select} aria-label="Order status">
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select name="payment" defaultValue={f.payment} className={ui.select} aria-label="Payment status">
          <option value="">All payments</option>
          {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select name="method" defaultValue={f.method} className={ui.select} aria-label="Payment method">
          <option value="">All methods</option>
          {(methods ?? []).map((m: { code: string; display_name: { en?: string } }) => <option key={m.code} value={m.code}>{m.display_name?.en ?? m.code}</option>)}
        </select>
        <select name="fulfilment" defaultValue={f.fulfilment} className={ui.select} aria-label="Fulfilment">
          <option value="">All fulfilment</option>
          <option value="ready_to_ship">Ready to ship only</option>
          <option value="made_to_order">Contains made to order</option>
        </select>
        <input name="country" defaultValue={f.country} placeholder="Country code (e.g. DE)" maxLength={2} className={ui.input} />
        <label className="flex items-center gap-2 text-sm"><span className="text-stone">From</span><input type="date" name="from" defaultValue={f.from} className={ui.input} /></label>
        <label className="flex items-center gap-2 text-sm"><span className="text-stone">To</span><input type="date" name="to" defaultValue={f.to} className={ui.input} /></label>
        <select name="sort" defaultValue={f.sort} className={ui.select} aria-label="Sort">
          {Object.entries(ORDER_SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="attention" value="1" defaultChecked={f.attention} className={ui.checkbox} /> Needs attention</label>
        <div className="flex gap-2">
          <button className={ui.btnPrimary}>Filter</button>
          {hasFilters && <Link href="/admin/orders" className={ui.btnSecondary}>Clear</Link>}
        </div>
      </form>

      {error && <p className="mb-4 text-sm text-danger">Orders could not be loaded: {error.message}</p>}

      {(orders ?? []).length === 0 ? (
        <EmptyState title={hasFilters ? "No orders match these filters" : "No orders yet"}>
          {hasFilters ? "Try removing a filter." : "Orders appear here as soon as a customer completes checkout."}
        </EmptyState>
      ) : (
        <>
          <DataTable>
            <thead>
              <tr>
                <th className={ui.th}>Order</th>
                <th className={ui.th}>Date</th>
                <th className={ui.th}>Customer</th>
                <th className={ui.th}>Destination</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Payment</th>
                <th className={`${ui.th} text-right`}>Total</th>
                <th className={ui.th}>Dispatch by</th>
              </tr>
            </thead>
            <tbody>
              {(orders ?? []).map((o: any) => ( // eslint-disable-line @typescript-eslint/no-explicit-any
                <tr key={o.id} className="hover:bg-porcelain/60">
                  <td className={ui.td}>
                    <Link href={`/admin/orders/${o.id}`} className="font-medium underline-offset-4 hover:underline">{o.order_number}</Link>
                    <div className="mt-1 flex gap-1">
                      {o.has_made_to_order && <StatusBadge status="made_to_order" label="Made to order" />}
                      {o.requires_attention && <StatusBadge status="warn" tone="warn" label="Attention" />}
                    </div>
                  </td>
                  <td className={`${ui.td} whitespace-nowrap text-stone`}>{fmtDateTime(o.created_at)}</td>
                  <td className={ui.td}><div>{o.full_name}</div><div className="text-xs text-stone">{o.email}</div></td>
                  <td className={`${ui.td} whitespace-nowrap`}>{countryName(o.shipping_address?.country)}</td>
                  <td className={ui.td}><StatusBadge status={o.status} /></td>
                  <td className={ui.td}><StatusBadge status={o.payment_status} /><div className="mt-1 text-xs text-stone">{humanize(o.payment_method)}</div></td>
                  <td className={`${ui.td} text-right`}><Money cents={o.total_cents} currency={o.currency} /></td>
                  <td className={`${ui.td} whitespace-nowrap text-stone`}>{fmtDay(o.estimated_dispatch_to)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <div className="mt-4 flex items-center justify-between text-sm text-stone">
            <span>{total} order{total === 1 ? "" : "s"} · page {f.page} of {pages}</span>
            <div className="flex gap-2">
              {f.page > 1 && <Link className={ui.btnSecondary} href={`/admin/orders${filtersToQuery(f, { page: f.page - 1 })}`}>← Previous</Link>}
              {f.page < pages && <Link className={ui.btnSecondary} href={`/admin/orders${filtersToQuery(f, { page: f.page + 1 })}`}>Next →</Link>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
