import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, DataTable, Money, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { countryName, fmtDate, fmtDateTime } from "@/lib/admin/b-format";
import { saveCustomerNotes } from "../actions";

export const metadata = { title: "Customer" };

export default async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("customers");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const { data: c } = await db.from("customers").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: orders }, { data: addresses }, { data: returns }, { data: sub }] = await Promise.all([
    db.from("orders").select("id, order_number, created_at, status, payment_status, total_cents, currency, total_eur_cents, refunded_cents, fx_rate").eq("customer_id", id).order("created_at", { ascending: false }),
    db.from("addresses").select("*").eq("customer_id", id).order("is_default", { ascending: false }),
    db.from("return_requests").select("id, return_number, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }),
    db.from("newsletter_subscribers").select("status").eq("email", c.email).maybeSingle(),
  ]);
  const paidOrders = (orders ?? []).filter((o) => ["paid", "partially_refunded"].includes(o.payment_status));
  const spent = paidOrders.reduce((s, o) => s + o.total_eur_cents - Math.round(o.refunded_cents / Number(o.fx_rate || 1)), 0);

  return (
    <div>
      <PageHeader back={{ href: "/admin/customers", label: "Customers" }} title={c.full_name || c.email}
        description={<>{c.email}{c.phone ? ` · ${c.phone}` : ""} · customer since {fmtDate(c.created_at)} · {c.user_id ? "registered account" : "guest checkout"}</>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="grid grid-cols-3 gap-4">
            <Card><div className="text-[11px] uppercase tracking-[0.14em] text-stone">Orders</div><div className="mt-1 font-serif text-3xl">{orders?.length ?? 0}</div></Card>
            <Card><div className="text-[11px] uppercase tracking-[0.14em] text-stone">Spent</div><div className="mt-1 font-serif text-3xl"><Money cents={spent} /></div></Card>
            <Card><div className="text-[11px] uppercase tracking-[0.14em] text-stone">Average</div><div className="mt-1 font-serif text-3xl"><Money cents={paidOrders.length ? Math.round(spent / paidOrders.length) : 0} /></div></Card>
          </div>
          <Card title="Orders">
            {(orders ?? []).length === 0 ? <p className="text-sm text-stone">No orders.</p> : (
              <DataTable>
                <thead><tr><th className={ui.th}>Order</th><th className={ui.th}>Date</th><th className={ui.th}>Status</th><th className={ui.th}>Payment</th><th className={`${ui.th} text-right`}>Total</th></tr></thead>
                <tbody>
                  {(orders ?? []).map((o) => (
                    <tr key={o.id}>
                      <td className={ui.td}><Link href={`/admin/orders/${o.id}`} className="underline-offset-4 hover:underline">{o.order_number}</Link></td>
                      <td className={ui.td}>{fmtDateTime(o.created_at)}</td>
                      <td className={ui.td}><StatusBadge status={o.status} /></td>
                      <td className={ui.td}><StatusBadge status={o.payment_status} /></td>
                      <td className={`${ui.td} text-right`}><Money cents={o.total_cents} currency={o.currency} /></td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
          </Card>
          {(returns ?? []).length > 0 && (
            <Card title="Returns">
              <ul className="space-y-2 text-sm">
                {(returns ?? []).map((r) => (
                  <li key={r.id} className="flex justify-between"><Link href={`/admin/returns/${r.id}`} className="underline-offset-4 hover:underline">{r.return_number}</Link><span className="flex items-center gap-2 text-stone">{fmtDate(r.created_at)} <StatusBadge status={r.status} /></span></li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Marketing">
            <p className="text-sm">E-mail marketing consent: <strong>{c.marketing_opt_in ? "Yes" : "No"}</strong></p>
            <p className="mt-1 text-sm">Newsletter: <strong>{sub?.status ?? "not subscribed"}</strong></p>
            <p className="mt-1 text-sm">Language: {c.locale === "sq" ? "Albanian" : "English"}</p>
          </Card>
          <Card title="Addresses">
            {(addresses ?? []).length === 0 ? <p className="text-sm text-stone">No saved addresses (guest addresses are stored on each order).</p> : (
              <ul className="space-y-4 text-sm">
                {(addresses ?? []).map((a) => (
                  <li key={a.id}>
                    {a.is_default && <StatusBadge status="ok" tone="ok" label="Default" />}
                    <div className="mt-1">{a.full_name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{[a.postal_code, a.city].filter(Boolean).join(" ")}<br />{countryName(a.country)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Internal notes">
            <ActionForm action={saveCustomerNotes} submitLabel="Save notes" submitClassName={ui.btnSecondary}>
              <input type="hidden" name="customerId" value={c.id} />
              <textarea name="notes" defaultValue={c.notes ?? ""} placeholder="Preferences, sizes, fittings… never shown to the customer" className={`${ui.textarea} min-h-40`} />
            </ActionForm>
          </Card>
        </div>
      </div>
    </div>
  );
}
