import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { addDays, fmtDay, isoWeekNumber, studioToday, weekStart } from "@/lib/admin/a-dates";
import { Card, Notice, PageHeader } from "@/components/admin/ui";
import { WeekRow, type WeekView } from "@/components/admin/production/week-row";

export const metadata = { title: "Capacity planner" };
const WEEKS = 12;

export default async function CapacityPage() {
  await requireAdmin("production");
  const db = await createClient();
  const first = weekStart(studioToday());
  const last = addDays(first, 7 * WEEKS - 1);
  const [{ data: weeks }, { data: settings }, { data: off }] = await Promise.all([
    db.from("production_weeks").select("week_start, capacity_units, used_units, note").gte("week_start", first).lte("week_start", last),
    db.from("store_settings").select("value").eq("key", "production").maybeSingle(),
    db.from("non_working_days").select("day, label").gte("day", first).lte("day", last),
  ]);
  const prod = (settings?.value ?? {}) as { weekly_capacity_units?: number | null; working_weekdays?: number[] };
  const def = prod.weekly_capacity_units ?? null;
  const byWeek = new Map((weeks ?? []).map((w) => [w.week_start as string, w]));
  const rows: WeekView[] = Array.from({ length: WEEKS }, (_, i) => {
    const ws = addDays(first, i * 7);
    const w = byWeek.get(ws);
    const override = (w?.capacity_units as number | null | undefined) ?? null;
    return {
      weekStart: ws, label: `Week ${isoWeekNumber(ws)}`, range: `${fmtDay(ws)} – ${fmtDay(addDays(ws, 6))}`,
      used: (w?.used_units as number | undefined) ?? 0, override, effective: override ?? def ?? 0, note: (w?.note as string | null) ?? "",
      daysOff: (off ?? []).filter((d) => d.day >= ws && d.day <= addDays(ws, 6)).map((d) => fmtDay(d.day, { weekday: "short", day: "numeric" })),
      isCurrent: i === 0,
    };
  });
  const totalCap = rows.reduce((s, r) => s + r.effective, 0);
  const totalUsed = rows.reduce((s, r) => s + r.used, 0);
  return (
    <>
      <PageHeader title="Capacity planner" back={{ href: "/admin/production", label: "Production" }}
        description="How many made-to-order pieces the studio can make each week. Checkout books each paid-for piece into the first week with room, and the delivery estimate customers see is based on this." />
      {def == null && <div className="mb-6"><Notice tone="warn">The default weekly capacity is not set yet. <Link href="/admin/production/settings" className="underline">Set it in production settings</Link> — until then, weeks without their own number have no capacity and made-to-order items cannot be booked.</Notice></div>}
      <p className="mb-4 text-sm text-stone">Next {WEEKS} weeks: <b className="text-ink">{totalUsed}</b> pieces booked of <b className="text-ink">{totalCap}</b>. Leave a week’s number empty to use the default ({def ?? "not set"}). Enter 0 for a week the studio is closed.</p>
      <Card className="[&>div]:p-0">
        <div className="hidden grid-cols-[150px_1fr_130px_1fr_auto] gap-3 border-b border-line px-4 py-2.5 text-[11px] uppercase tracking-[0.12em] text-stone lg:grid">
          <span>Week</span><span>Booked</span><span>Capacity</span><span>Note</span><span />
        </div>
        {rows.map((w) => <WeekRow key={w.weekStart} w={w} defaultCapacity={def} />)}
      </Card>
    </>
  );
}
