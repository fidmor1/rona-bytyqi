import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, DataTable, EmptyState, Money, PageHeader, StatusBadge, humanize, ui } from "@/components/admin/ui";
import { cleanSearch } from "@/lib/admin/b-common";
import { fmtDateTime } from "@/lib/admin/b-format";
import { PAYMENT_STATUSES } from "@/lib/types";

export const metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireAdmin("payments");
  const sp = await searchParams;
  const q = cleanSearch(sp.q);
  const status = PAYMENT_STATUSES.includes(sp.status as never) ? sp.status! : "";
  const method = /^[a-z_]{2,40}$/.test(sp.method ?? "") ? sp.method! : "";
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const db = await createClient();

  const { data: methods } = await db.from("payment_methods").select("code, kind, display_name, is_enabled").order("sort_order");
  const manualCodes = (methods ?? []).filter((m) => m.kind === "manual_transfer").map((m) => m.code);

  const { data: queue } = manualCodes.length
    ? await db.from("payments")
        .select("id, order_id, method_code, amount_cents, currency, status, customer_reference, customer_reference_at, created_at, orders!inner(order_number, full_name, status, reservation_expires_at)")
        .in("method_code", manualCodes).in("status", ["pending", "processing"]).eq("orders.status", "awaiting_payment")
        .order("customer_reference_at", { ascending: true, nullsFirst: false }).limit(50)
    : { data: [] };

  let list = db.from("payments")
    .select("id, order_id, method_code, provider, provider_payment_id, customer_reference, amount_cents, currency, status, refunded_cents, created_at, paid_at, orders(order_number, full_name, email)", { count: "exact" })
    .order("created_at", { ascending: false });
  if (status) list = list.eq("status", status);
  if (method) list = list.eq("method_code", method);
  if (q) {
    const { data: os } = await db.from("orders").select("id").or(`order_number.ilike.%${q}%,email.ilike.%${q}%,full_name.ilike.%${q}%`).limit(100);
    const ids = (os ?? []).map((o) => o.id);
    const parts = [`customer_reference.ilike.%${q}%`, `provider_payment_id.ilike.%${q}%`];
    if (ids.length) parts.push(`order_id.in.(${ids.join(",")})`);
    list = list.or(parts.join(","));
  }
  const size = 30;
  const { data: payments, count } = await list.range((page - 1) * size, page * size - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / size));
  const qs = (p: number) => `?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(method && { method }), page: String(p) })}`;

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Card payments are confirmed automatically by the bank. Money transfers (Western Union, MoneyGram, Ria) must be verified by you here."
        actions={<>
          <Link href="/admin/payments/methods" className={ui.btnSecondary}>Payment methods</Link>
          {session.role === "super_admin" && <Link href="/admin/payments/events" className={ui.btnSecondary}>Provider notifications</Link>}
        </>}
      />

      <Card title={`Transfers to verify (${queue?.length ?? 0})`} className="mb-8">
        {(queue ?? []).length === 0 ? (
          <p className="text-sm text-stone">Nothing waiting. Orders paid by money transfer appear here until you confirm the funds were received.</p>
        ) : (
          <ul className="divide-y divide-line">
            {(queue ?? []).map((p) => {
              const o = (Array.isArray(p.orders) ? p.orders[0] : p.orders) as { order_number: string; full_name: string; reservation_expires_at: string | null };
              return (
                <li key={p.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <span className="font-medium">{o.order_number}</span> · {o.full_name} · {humanize(p.method_code)} · <Money cents={p.amount_cents} currency={p.currency} />
                    <div className="text-xs text-stone">
                      {p.customer_reference ? <>Customer reference <strong className="text-ink">{p.customer_reference}</strong> submitted {fmtDateTime(p.customer_reference_at)}</> : "No reference submitted yet"}
                      {o.reservation_expires_at && <> · reserved until {fmtDateTime(o.reservation_expires_at)}</>}
                    </div>
                  </div>
                  <Link href={`/admin/payments/${p.id}`} className={p.customer_reference ? ui.btnPrimary : ui.btnSecondary}>{p.customer_reference ? "Verify" : "Open"}</Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <form method="get" className="mb-4 grid gap-3 sm:grid-cols-4">
        <input name="q" defaultValue={q} placeholder="Order, customer, reference, transaction" className={`${ui.input} sm:col-span-2`} />
        <select name="status" defaultValue={status} className={ui.select} aria-label="Status">
          <option value="">All statuses</option>
          {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <div className="flex gap-2">
          <select name="method" defaultValue={method} className={ui.select} aria-label="Method">
            <option value="">All methods</option>
            {(methods ?? []).map((m) => <option key={m.code} value={m.code}>{(m.display_name as { en?: string })?.en ?? m.code}</option>)}
          </select>
          <button className={ui.btnPrimary}>Filter</button>
        </div>
      </form>

      {(payments ?? []).length === 0 ? <EmptyState title="No payments found" /> : (
        <DataTable>
          <thead><tr>
            <th className={ui.th}>Date</th><th className={ui.th}>Order</th><th className={ui.th}>Customer</th><th className={ui.th}>Method</th>
            <th className={ui.th}>Reference</th><th className={`${ui.th} text-right`}>Amount</th><th className={ui.th}>Status</th><th className={ui.th}>Refunds</th>
          </tr></thead>
          <tbody>
            {(payments ?? []).map((p) => {
              const o = (Array.isArray(p.orders) ? p.orders[0] : p.orders) as { order_number: string; full_name: string; email: string } | null;
              return (
                <tr key={p.id} className="hover:bg-porcelain/60">
                  <td className={`${ui.td} whitespace-nowrap text-stone`}>{fmtDateTime(p.created_at)}</td>
                  <td className={ui.td}><Link href={`/admin/orders/${p.order_id}`} className="underline-offset-4 hover:underline">{o?.order_number}</Link></td>
                  <td className={ui.td}>{o?.full_name}<div className="text-xs text-stone">{o?.email}</div></td>
                  <td className={ui.td}>{humanize(p.method_code)}<div className="text-xs text-stone">{p.provider}</div></td>
                  <td className={`${ui.td} text-xs`}>{p.provider_payment_id ?? p.customer_reference ?? "—"}</td>
                  <td className={`${ui.td} text-right`}><Money cents={p.amount_cents} currency={p.currency} /></td>
                  <td className={ui.td}><Link href={`/admin/payments/${p.id}`}><StatusBadge status={p.status} /></Link></td>
                  <td className={ui.td}>{p.refunded_cents > 0 ? <Money cents={p.refunded_cents} currency={p.currency} /> : <span className="text-mist">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
      {pages > 1 && (
        <div className="mt-4 flex justify-end gap-2">
          {page > 1 && <Link href={qs(page - 1)} className={ui.btnSecondary}>← Previous</Link>}
          {page < pages && <Link href={qs(page + 1)} className={ui.btnSecondary}>Next →</Link>}
        </div>
      )}
    </div>
  );
}
