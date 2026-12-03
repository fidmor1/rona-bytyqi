import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { fmtDay, isoWeekNumber, studioToday } from "@/lib/admin/a-dates";
import { EmptyState, Notice, PageHeader, Stat, ui } from "@/components/admin/ui";
import { JobCard, type JobView } from "@/components/admin/production/job-card";
import { STAGES } from "@/lib/admin/a-production-stages";

export const metadata = { title: "Production" };

const ACTIVE = STAGES.map((s) => s.value);

export default async function ProductionPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  await requireAdmin("production");
  const sp = await searchParams;
  const view = sp.view === "unpaid" || sp.view === "done" ? sp.view : "active";
  const db = await createClient();
  const today = studioToday();

  let query = db.from("production_jobs")
    .select("id, status, quantity, week_start, estimated_completion, assigned_to, production_notes, custom_measurements, order_id, orders(order_number, full_name, payment_status), order_items(product_name, size, color)")
    .order(view === "done" ? "updated_at" : "estimated_completion", { ascending: view !== "done" })
    .limit(view === "done" ? 100 : 400);
  if (view === "active") query = query.in("status", ACTIVE);
  else if (view === "unpaid") query = query.eq("status", "awaiting_payment");
  else query = query.in("status", ["shipped", "completed"]);
  const { data, error } = await query;

  const [{ count: unpaidCount }, { data: settings }] = await Promise.all([
    db.from("production_jobs").select("id", { count: "exact", head: true }).eq("status", "awaiting_payment"),
    db.from("store_settings").select("value").eq("key", "production").maybeSingle(),
  ]);

  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);
  const jobs: JobView[] = (data ?? []).map((j) => {
    const o = one(j.orders as unknown as { order_number: string; full_name: string; payment_status: string } | null);
    const it = one(j.order_items as unknown as { product_name: string; size: string; color: string } | null);
    const daysLeft = Math.round((Date.parse(j.estimated_completion) - Date.parse(today)) / 86400000);
    const done = ["ready_for_dispatch", "shipped", "completed"].includes(j.status);
    return {
      id: j.id, status: j.status, orderId: j.order_id, orderNumber: o?.order_number ?? "—", customer: o?.full_name ?? "",
      paid: ["paid", "partially_refunded"].includes(o?.payment_status ?? ""),
      product: it?.product_name ?? "Item", size: it?.size ?? "", color: it?.color ?? "", quantity: j.quantity,
      weekLabel: `Week ${isoWeekNumber(j.week_start)}`, estimatedCompletion: j.estimated_completion,
      estimatedCompletionLabel: fmtDay(j.estimated_completion, { weekday: "short", day: "numeric", month: "short" }),
      overdue: !done && view !== "done" && daysLeft < 0, daysLeft,
      assignedTo: j.assigned_to ?? "", notes: j.production_notes ?? "",
      measurements: Object.entries((j.custom_measurements as Record<string, unknown> | null) ?? {}).map(([k, v]) => [k, String(v)]),
    };
  });

  const q = sp.q?.trim().toLowerCase();
  const shown = q ? jobs.filter((j) => [j.orderNumber, j.customer, j.product, j.assignedTo].some((s) => s.toLowerCase().includes(q))) : jobs;
  const overdue = jobs.filter((j) => j.overdue).length;
  const dueThisWeek = jobs.filter((j) => !j.overdue && j.daysLeft <= 7 && j.status !== "ready_for_dispatch").length;
  const pieces = jobs.filter((j) => j.status !== "ready_for_dispatch").reduce((s, j) => s + j.quantity, 0);
  const capacity = (settings?.value as { weekly_capacity_units?: number | null } | null)?.weekly_capacity_units;

  return (
    <>
      <PageHeader title="Production" description="Every made-to-order piece, from payment to ready-to-ship. Move a piece to its next stage with one click; the order status follows automatically."
        actions={<>
          <Link href="/admin/production/capacity" className={ui.btnSecondary}>Capacity planner</Link>
          <Link href="/admin/production/settings" className={ui.btnSecondary}>Settings & days off</Link>
        </>} />

      {capacity == null && (
        <div className="mb-6"><Notice tone="warn">Weekly production capacity is not set, so made-to-order products cannot be booked at checkout. <Link href="/admin/production/settings" className="underline">Set it now</Link>.</Notice></div>
      )}
      {error && <div className="mb-6"><Notice tone="danger">Could not load production jobs: {error.message}</Notice></div>}

      {view === "active" && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Pieces in production" value={pieces} />
          <Stat label="Late" value={overdue} tone={overdue ? "warn" : undefined} hint={overdue ? "Past the promised completion date" : "Nothing late"} />
          <Stat label="Due within 7 days" value={dueThisWeek} />
          <Stat label="Ready to ship" value={jobs.filter((j) => j.status === "ready_for_dispatch").length} href="/admin/orders?status=ready_for_dispatch" />
        </div>
      )}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav className="flex gap-1 text-sm">
          {[["active", "In production"], ["unpaid", `Awaiting payment${unpaidCount ? ` (${unpaidCount})` : ""}`], ["done", "Shipped / done"]].map(([k, label]) => (
            <Link key={k} href={`/admin/production?view=${k}`} className={clsx("rounded-sm px-3 py-1.5", view === k ? "bg-ink text-ivory" : "text-stone hover:text-ink")}>{label}</Link>
          ))}
        </nav>
        <form className="flex gap-2"><input type="hidden" name="view" value={view} /><input name="q" defaultValue={sp.q} placeholder="Order, customer, dress, person…" className={clsx(ui.input, "h-9 sm:w-72")} /></form>
      </div>

      {shown.length === 0 ? (
        <EmptyState title={view === "active" ? "No pieces in production" : view === "unpaid" ? "No orders waiting for payment" : "Nothing here yet"}>
          {view === "active" && "Made-to-order pieces appear here as soon as the order is paid."}
        </EmptyState>
      ) : view === "active" ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8 lg:mx-0 lg:px-0">
          <div className="grid min-w-[1100px] grid-cols-6 gap-3">
            {STAGES.map((s) => {
              const col = shown.filter((j) => j.status === s.value);
              return (
                <section key={s.value} className="rounded-sm bg-porcelain p-2">
                  <h2 className="mb-2 flex items-center justify-between px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-charcoal">
                    {s.label}<span className="text-stone">{col.reduce((n, j) => n + j.quantity, 0)}</span>
                  </h2>
                  <div className="space-y-2">{col.map((j) => <JobCard key={j.id} job={j} />)}</div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {view === "unpaid" && <p className="col-span-full text-sm text-stone">These pieces have a reserved production slot but the payment is not confirmed yet. They move to “Waiting to start” automatically when the payment is confirmed on the order.</p>}
          {shown.map((j) => <JobCard key={j.id} job={j} />)}
        </div>
      )}
    </>
  );
}
