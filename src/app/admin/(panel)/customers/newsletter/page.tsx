import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { DataTable, EmptyState, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { cleanSearch } from "@/lib/admin/b-common";
import { fmtDate } from "@/lib/admin/b-format";
import { CustomerTabs } from "../tabs";

export const metadata = { title: "Newsletter" };

export default async function NewsletterPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("customers");
  const sp = await searchParams;
  const q = cleanSearch(sp.q);
  const status = ["pending", "subscribed", "unsubscribed"].includes(sp.status ?? "") ? sp.status! : "";
  const db = await createClient();
  let query = db.from("newsletter_subscribers").select("*", { count: "exact" }).order("created_at", { ascending: false });
  if (q) query = query.ilike("email", `%${q}%`);
  if (status) query = query.eq("status", status);
  const { data: subs, count } = await query.limit(500);
  const { count: subscribed } = await db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("status", "subscribed");
  return (
    <div>
      <PageHeader title="Customers" description="Newsletter subscribers who gave consent to receive marketing e-mails."
        actions={<a href={`/admin/customers/newsletter/export${status ? `?status=${status}` : "?status=subscribed"}`} className={ui.btnSecondary}>Export CSV</a>} />
      <CustomerTabs active="newsletter" />
      <p className="mb-4 text-sm text-stone"><strong className="text-ink">{subscribed ?? 0}</strong> confirmed subscribers. Only export &ldquo;subscribed&rdquo; contacts to your e-mail marketing service.</p>
      <form method="get" className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="E-mail" className={`${ui.input} max-w-xs`} />
        <select name="status" defaultValue={status} className={`${ui.select} max-w-48`} aria-label="Status">
          <option value="">All</option><option value="subscribed">Subscribed</option><option value="pending">Pending confirmation</option><option value="unsubscribed">Unsubscribed</option>
        </select>
        <button className={ui.btnPrimary}>Filter</button>
      </form>
      {(subs ?? []).length === 0 ? <EmptyState title="No subscribers" /> : (
        <DataTable>
          <thead><tr><th className={ui.th}>E-mail</th><th className={ui.th}>Status</th><th className={ui.th}>Language</th><th className={ui.th}>Source</th><th className={ui.th}>Consent</th><th className={ui.th}>Unsubscribed</th></tr></thead>
          <tbody>
            {(subs ?? []).map((s) => (
              <tr key={s.id}>
                <td className={ui.td}>{s.email}</td>
                <td className={ui.td}><StatusBadge status={s.status === "subscribed" ? "ok" : s.status === "pending" ? "warn" : "neutral"} tone={s.status === "subscribed" ? "ok" : s.status === "pending" ? "warn" : "neutral"} label={s.status} /></td>
                <td className={ui.td}>{s.locale.toUpperCase()}</td>
                <td className={ui.td}>{s.source ?? "—"}</td>
                <td className={ui.td}>{fmtDate(s.consent_at)}</td>
                <td className={ui.td}>{fmtDate(s.unsubscribed_at)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {(count ?? 0) > 500 && <p className="mt-3 text-xs text-stone">Showing the latest 500 of {count}. Use export for the full list.</p>}
    </div>
  );
}
