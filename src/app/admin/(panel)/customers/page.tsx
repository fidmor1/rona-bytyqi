import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { DataTable, EmptyState, Money, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { cleanSearch } from "@/lib/admin/b-common";
import { fmtDate } from "@/lib/admin/b-format";
import { CustomerTabs } from "./tabs";

export const metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("customers");
  const sp = await searchParams;
  const q = cleanSearch(sp.q);
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const size = 30;
  const db = await createClient();
  let query = db.from("customers").select("id, email, full_name, phone, marketing_opt_in, user_id, created_at", { count: "exact" }).order("created_at", { ascending: false });
  if (q) query = query.or(`email.ilike.%${q}%,full_name.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data: customers, count } = await query.range((page - 1) * size, page * size - 1);
  const ids = (customers ?? []).map((c) => c.id);
  const { data: orders } = ids.length
    ? await db.from("orders").select("customer_id, total_eur_cents, refunded_cents, fx_rate, payment_status, created_at").in("customer_id", ids)
    : { data: [] };
  const stats = new Map<string, { orders: number; spent: number; last: string }>();
  for (const o of orders ?? []) {
    const s = stats.get(o.customer_id) ?? { orders: 0, spent: 0, last: "" };
    s.orders++;
    if (["paid", "partially_refunded"].includes(o.payment_status)) s.spent += o.total_eur_cents - Math.round(o.refunded_cents / Number(o.fx_rate || 1));
    if (o.created_at > s.last) s.last = o.created_at;
    stats.set(o.customer_id, s);
  }
  const pages = Math.max(1, Math.ceil((count ?? 0) / size));

  return (
    <div>
      <PageHeader title="Customers" description="Everyone who has ordered or created an account." />
      <CustomerTabs active="customers" />
      <form method="get" className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Name, e-mail or phone" className={`${ui.input} max-w-md`} />
        <button className={ui.btnPrimary}>Search</button>
      </form>
      {(customers ?? []).length === 0 ? <EmptyState title={q ? "No customers match" : "No customers yet"} /> : (
        <DataTable>
          <thead><tr>
            <th className={ui.th}>Customer</th><th className={ui.th}>Phone</th><th className={ui.th}>Account</th>
            <th className={`${ui.th} text-right`}>Orders</th><th className={`${ui.th} text-right`}>Spent (EUR)</th><th className={ui.th}>Last order</th><th className={ui.th}>Marketing</th>
          </tr></thead>
          <tbody>
            {(customers ?? []).map((c) => {
              const s = stats.get(c.id);
              return (
                <tr key={c.id} className="hover:bg-porcelain/60">
                  <td className={ui.td}><Link href={`/admin/customers/${c.id}`} className="font-medium underline-offset-4 hover:underline">{c.full_name || "—"}</Link><div className="text-xs text-stone">{c.email}</div></td>
                  <td className={ui.td}>{c.phone ?? "—"}</td>
                  <td className={ui.td}>{c.user_id ? "Registered" : "Guest"}</td>
                  <td className={`${ui.td} text-right`}>{s?.orders ?? 0}</td>
                  <td className={`${ui.td} text-right`}><Money cents={s?.spent ?? 0} /></td>
                  <td className={ui.td}>{s?.last ? fmtDate(s.last) : "—"}</td>
                  <td className={ui.td}>{c.marketing_opt_in ? <StatusBadge status="ok" tone="ok" label="Opted in" /> : <span className="text-mist">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
      {pages > 1 && (
        <div className="mt-4 flex justify-end gap-2">
          {page > 1 && <Link href={`?${new URLSearchParams({ ...(q && { q }), page: String(page - 1) })}`} className={ui.btnSecondary}>← Previous</Link>}
          {page < pages && <Link href={`?${new URLSearchParams({ ...(q && { q }), page: String(page + 1) })}`} className={ui.btnSecondary}>Next →</Link>}
        </div>
      )}
    </div>
  );
}
