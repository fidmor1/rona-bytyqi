import { requireAdmin } from "@/lib/auth/admin";
import { loadMovements, REASON_LABELS } from "@/lib/admin/a-movements";
import { DataTable, EmptyState, PageHeader, ui } from "@/components/admin/ui";
import clsx from "clsx";

export const metadata = { title: "Stock history" };

export default async function MovementsPage({ searchParams }: { searchParams: Promise<{ q?: string; reason?: string; from?: string; to?: string }> }) {
  await requireAdmin("inventory");
  const sp = await searchParams;
  const rows = await loadMovements(sp);
  const exportHref = `/admin/inventory/movements/export?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString()}`;
  const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Belgrade" });
  const sign = (n: number) => (n > 0 ? `+${n}` : n === 0 ? "—" : String(n));
  return (
    <>
      <PageHeader title="Stock history" back={{ href: "/admin/inventory", label: "Inventory" }}
        description="Every stock change: when, which item, how much, why and by whom. This history cannot be edited."
        actions={<a href={exportHref} className={ui.btnSecondary}>Export CSV</a>} />
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <input name="q" defaultValue={sp.q} placeholder="SKU…" className={ui.input} />
        <select name="reason" defaultValue={sp.reason ?? ""} className={ui.select}>
          <option value="">All reasons</option>
          {Object.entries(REASON_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="date" name="from" defaultValue={sp.from} className={ui.input} aria-label="From" />
        <input type="date" name="to" defaultValue={sp.to} className={ui.input} aria-label="To" />
        <button className={ui.btnSecondary}>Filter</button>
      </form>
      {rows.length === 0 ? <EmptyState title="No stock changes found" /> : (
        <DataTable>
          <thead><tr>
            <th className={ui.th}>Date</th><th className={ui.th}>Item</th><th className={ui.th}>Reason</th>
            <th className={clsx(ui.th, "text-right")}>Stock</th><th className={clsx(ui.th, "text-right")}>Reserved</th>
            <th className={clsx(ui.th, "text-right")}>After</th><th className={ui.th}>Note</th><th className={ui.th}>By</th>
          </tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td className={clsx(ui.td, "whitespace-nowrap text-xs text-stone")}>{fmt.format(new Date(m.at))}</td>
                <td className={ui.td}><div className="font-medium">{m.product}</div><div className="text-xs text-stone">{m.size} / {m.color} · <span className="font-mono">{m.sku}</span></div></td>
                <td className={clsx(ui.td, "text-xs")}>{REASON_LABELS[m.reason] ?? m.reason}</td>
                <td className={clsx(ui.td, "text-right tabular-nums", m.onHandChange < 0 ? "text-danger" : m.onHandChange > 0 && "text-success")}>{sign(m.onHandChange)}</td>
                <td className={clsx(ui.td, "text-right tabular-nums text-stone")}>{sign(m.reservedChange)}</td>
                <td className={clsx(ui.td, "text-right text-xs tabular-nums text-stone")}>{m.onHandAfter} / {m.reservedAfter} res.</td>
                <td className={clsx(ui.td, "max-w-xs text-xs")}>{m.note}</td>
                <td className={clsx(ui.td, "text-xs text-stone")}>{m.actor}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {rows.length === 300 && <p className="mt-3 text-xs text-stone">Showing the latest 300 changes. Narrow the filters or export for more.</p>}
    </>
  );
}
