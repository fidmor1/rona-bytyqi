import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { cleanSearch } from "@/lib/admin/b-common";
import { fmtDate } from "@/lib/admin/b-format";
import { describeDiscount, discountState, type DiscountRow } from "@/components/admin/discounts/discount-form";

export const metadata = { title: "Discounts" };

export default async function DiscountsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("discounts");
  const sp = await searchParams;
  const q = cleanSearch(sp.q);
  const show = sp.show === "all" ? "all" : sp.show === "inactive" ? "inactive" : "active";
  const db = await createClient();
  let query = db.from("discount_codes").select("*").order("created_at", { ascending: false }).limit(200);
  if (q) query = query.or(`code.ilike.%${q}%,description.ilike.%${q}%`);
  if (show === "active") query = query.eq("is_active", true);
  if (show === "inactive") query = query.eq("is_active", false);
  const { data, error } = await query;
  const rows = (data ?? []) as DiscountRow[];

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Discounts"
        description="Discount codes customers can enter at checkout. Discounts apply to the dresses; shipping is only affected by free-shipping codes."
        actions={<Link href="/admin/discounts/new" className={ui.btnPrimary}>New discount</Link>}
      />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <input name="q" defaultValue={q} placeholder="Search code or description" className={`${ui.input} w-64`} />
        <select name="show" defaultValue={show} className={ui.select}>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="all">All</option>
        </select>
        <button className={ui.btnSecondary}>Apply</button>
      </form>
      {error && <p className="mb-4 text-sm text-danger">Could not load discounts. Please refresh.</p>}
      {rows.length === 0 ? (
        <EmptyState title="No discount codes" action={<Link href="/admin/discounts/new" className={ui.btnPrimary}>Create one</Link>}>
          Create a code such as WELCOME10 for newsletter subscribers or a private code for VIP clients.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-line bg-white">
          <table className={ui.table}>
            <thead>
              <tr>
                <th className={ui.th}>Code</th>
                <th className={ui.th}>Discount</th>
                <th className={ui.th}>Used</th>
                <th className={ui.th}>Valid</th>
                <th className={ui.th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const st = discountState(d);
                return (
                  <tr key={d.id} className="hover:bg-porcelain/60">
                    <td className={ui.td}>
                      <Link href={`/admin/discounts/${d.id}`} className="font-medium tracking-wide underline-offset-4 hover:underline">{d.code}</Link>
                      {d.description && <div className="text-xs text-stone">{d.description}</div>}
                    </td>
                    <td className={ui.td}>
                      {describeDiscount(d)}
                      {(d.product_ids.length > 0 || d.category_ids.length > 0) && <div className="text-xs text-stone">Selected dresses only</div>}
                    </td>
                    <td className={ui.td}>{d.uses_count}{d.max_uses != null ? ` / ${d.max_uses}` : ""}{d.once_per_customer ? <div className="text-xs text-stone">once per customer</div> : null}</td>
                    <td className={ui.td}>{d.starts_at || d.ends_at ? `${d.starts_at ? fmtDate(d.starts_at) : "now"} → ${d.ends_at ? fmtDate(d.ends_at) : "no end"}` : "Always"}</td>
                    <td className={ui.td}><StatusBadge status={st.status} label={st.label} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
