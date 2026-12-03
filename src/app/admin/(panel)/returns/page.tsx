import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, StatusBadge, humanize, ui } from "@/components/admin/ui";
import { cleanSearch } from "@/lib/admin/b-common";
import { fmtDateTime, money2 } from "@/lib/admin/b-format";
import { RETURN_STATUS_LIST } from "@/components/admin/returns/labels";

export const metadata = { title: "Returns" };
const PAGE_SIZE = 25;

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("returns");
  const sp = await searchParams;
  const status = RETURN_STATUS_LIST.includes(sp.status as never) ? sp.status! : sp.status === "all" ? "all" : "open";
  const q = cleanSearch(sp.q);
  const page = Math.max(1, Number(sp.page) || 1);
  const db = await createClient();

  let query = db
    .from("return_requests")
    .select("id, return_number, status, reason, email, created_at, refund_amount_cents, orders!inner(order_number, currency, full_name), return_items(quantity, order_items(fulfilment_type, custom_measurements))", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (status === "open") query = query.in("status", ["requested", "approved", "in_transit", "received"]);
  else if (status !== "all") query = query.eq("status", status);
  if (q) query = query.or(`return_number.ilike.%${q}%,email.ilike.%${q}%`);
  const { data, count, error } = await query;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (data ?? []) as any[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const qs = (p: number) => `?${new URLSearchParams({ status, ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="max-w-6xl">
      <PageHeader title="Returns" description="Return requests from customers. Approve or reject, track the parcel back, check each piece, restock and refund." />
      <form className="mb-6 flex flex-wrap items-end gap-3" method="get">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">Search</span>
          <input name="q" defaultValue={q} placeholder="Return number or e-mail" className={`${ui.input} w-64`} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">Status</span>
          <select name="status" defaultValue={status} className={ui.select}>
            <option value="open">Open (needs action)</option>
            <option value="all">All</option>
            {RETURN_STATUS_LIST.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </select>
        </label>
        <button className={ui.btnSecondary}>Apply</button>
      </form>

      {error && <p className="mb-4 text-sm text-danger">Could not load returns. Please refresh.</p>}
      {rows.length === 0 ? (
        <EmptyState title="No returns">{status === "open" ? "Nothing waiting for you." : "No returns match these filters."}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-line bg-white">
          <table className={ui.table}>
            <thead>
              <tr>
                <th className={ui.th}>Return</th>
                <th className={ui.th}>Order</th>
                <th className={ui.th}>Customer</th>
                <th className={ui.th}>Reason</th>
                <th className={ui.th}>Items</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Requested</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const items = r.return_items ?? [];
                const mto = items.some((i: { order_items?: { fulfilment_type?: string } }) => i.order_items?.fulfilment_type === "made_to_order");
                const custom = items.some((i: { order_items?: { custom_measurements?: unknown } }) => i.order_items?.custom_measurements);
                return (
                  <tr key={r.id} className="hover:bg-porcelain/60">
                    <td className={ui.td}><Link href={`/admin/returns/${r.id}`} className="font-medium underline-offset-4 hover:underline">{r.return_number}</Link></td>
                    <td className={ui.td}>{r.orders?.order_number}</td>
                    <td className={ui.td}>{r.orders?.full_name}<div className="text-xs text-stone">{r.email}</div></td>
                    <td className={ui.td}>{humanize(r.reason)}</td>
                    <td className={ui.td}>
                      {items.reduce((s: number, i: { quantity: number }) => s + i.quantity, 0)}
                      <span className="ml-2 inline-flex gap-1">
                        {custom && <StatusBadge status="custom" label="Custom measurements" tone="warn" />}
                        {!custom && mto && <StatusBadge status="mto" label="Made to order" tone="info" />}
                      </span>
                    </td>
                    <td className={ui.td}>
                      <StatusBadge status={r.status} />
                      {r.refund_amount_cents != null && <div className="text-xs text-stone">{money2(r.refund_amount_cents, r.orders?.currency ?? "EUR")}</div>}
                    </td>
                    <td className={ui.td}>{fmtDateTime(r.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-stone">
          <span>Page {page} of {pages} · {count} returns</span>
          <span className="flex gap-3">
            {page > 1 && <Link href={qs(page - 1)} className="hover:text-ink">← Previous</Link>}
            {page < pages && <Link href={qs(page + 1)} className="hover:text-ink">Next →</Link>}
          </span>
        </div>
      )}
    </div>
  );
}
