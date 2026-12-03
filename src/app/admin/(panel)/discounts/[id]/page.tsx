import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Notice, PageHeader, Stat, StatusBadge, ui } from "@/components/admin/ui";
import { ActionButton } from "@/lib/admin/b-form";
import { fmtDateTime, money2 } from "@/lib/admin/b-format";
import { DiscountForm, describeDiscount, discountState, type DiscountRow } from "@/components/admin/discounts/discount-form";
import { loadDiscountOptions } from "@/lib/admin/b-discounts";
import { deleteDiscount, toggleDiscount } from "../actions";

export const metadata = { title: "Discount" };

/* eslint-disable @typescript-eslint/no-explicit-any */

export default async function DiscountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireAdmin("discounts");
  const { id } = await params;
  const { created } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const { data } = await db.from("discount_codes").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const d = data as DiscountRow;
  const [{ products, categories }, { data: redemptions }] = await Promise.all([
    loadDiscountOptions(),
    db.from("discount_redemptions")
      .select("id, email, is_void, created_at, orders(id, order_number, currency, discount_cents, total_cents, payment_status)")
      .eq("discount_id", id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const reds = (redemptions ?? []) as any[];
  const valid = reds.filter((r) => !r.is_void);
  const paid = valid.filter((r) => ["paid", "partially_refunded", "refunded"].includes(r.orders?.payment_status));
  const byCurrency = new Map<string, { discount: number; total: number }>();
  for (const r of paid) {
    const c = r.orders?.currency ?? "EUR";
    const cur = byCurrency.get(c) ?? { discount: 0, total: 0 };
    cur.discount += r.orders?.discount_cents ?? 0;
    cur.total += r.orders?.total_cents ?? 0;
    byCurrency.set(c, cur);
  }
  const st = discountState(d);

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={d.code}
        back={{ href: "/admin/discounts", label: "Discounts" }}
        description={describeDiscount(d)}
        actions={
          <div className="flex items-center gap-3">
            <StatusBadge status={st.status} label={st.label} />
            <ActionButton action={toggleDiscount} fields={{ discountId: d.id, active: String(!d.is_active) }} label={d.is_active ? "Deactivate" : "Activate"} className={ui.btnSecondary} />
          </div>
        }
      />
      {created && <div className="mb-6"><Notice tone="ok">Discount created. Customers can use it at checkout while it is active.</Notice></div>}

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Times used" value={`${d.uses_count}${d.max_uses != null ? ` / ${d.max_uses}` : ""}`} hint="Counted when an order is placed" />
        <Stat label="Paid orders" value={paid.length} />
        <Stat
          label="Discount given (paid)"
          value={byCurrency.size === 0 ? "—" : [...byCurrency.entries()].map(([c, v]) => money2(v.discount, c)).join(" · ")}
          hint={byCurrency.size === 0 ? undefined : `Order value: ${[...byCurrency.entries()].map(([c, v]) => money2(v.total, c)).join(" · ")}`}
        />
      </div>

      <div className="space-y-8">
        <Card title="Settings">
          <DiscountForm d={d} products={products} categories={categories} />
        </Card>

        <Card title="Orders using this code">
          {reds.length === 0 ? (
            <p className="text-sm text-stone">Not used yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className={ui.table}>
                <thead>
                  <tr><th className={ui.th}>Order</th><th className={ui.th}>Customer</th><th className={ui.th}>Discount</th><th className={ui.th}>Payment</th><th className={ui.th}>Date</th></tr>
                </thead>
                <tbody>
                  {reds.map((r) => (
                    <tr key={r.id} className={r.is_void ? "opacity-50" : undefined}>
                      <td className={ui.td}>{r.orders ? <Link href={`/admin/orders/${r.orders.id}`} className="underline-offset-4 hover:underline">{r.orders.order_number}</Link> : "—"}{r.is_void && <div className="text-xs text-stone">Void (order cancelled / expired)</div>}</td>
                      <td className={ui.td}>{r.email}</td>
                      <td className={ui.td}>{r.orders ? money2(r.orders.discount_cents, r.orders.currency) : "—"}</td>
                      <td className={ui.td}>{r.orders && <StatusBadge status={r.orders.payment_status} />}</td>
                      <td className={ui.td}>{fmtDateTime(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {reds.length === 0 && (
          <Card title="Delete">
            <p className="mb-3 text-sm text-stone">This code has never been used, so it can be deleted permanently.</p>
            <ActionButton action={deleteDiscount} fields={{ discountId: d.id }} label="Delete discount" className={ui.btnDanger} confirm={`Delete ${d.code} permanently?`} />
          </Card>
        )}
      </div>
    </div>
  );
}
