import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { fmtDay, studioToday } from "@/lib/admin/a-dates";
import { Card, PageHeader, ui } from "@/components/admin/ui";
import { AddDaysOffForm, ProductionSettingsForm, RemoveDayButton } from "@/components/admin/production/settings-forms";

export const metadata = { title: "Production settings" };

export default async function ProductionSettingsPage() {
  await requireAdmin("production");
  const db = await createClient();
  const today = studioToday();
  const [{ data: settings }, { data: days }] = await Promise.all([
    db.from("store_settings").select("value").eq("key", "production").maybeSingle(),
    db.from("non_working_days").select("day, label").gte("day", today).order("day").limit(200),
  ]);
  const v = (settings?.value ?? {}) as { weekly_capacity_units?: number | null; booking_horizon_weeks?: number; working_weekdays?: number[] };
  return (
    <>
      <PageHeader title="Production settings" back={{ href: "/admin/production", label: "Production" }}
        description="These settings decide which production week a new made-to-order piece is booked into and the dispatch estimate customers see." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Studio capacity">
          <ProductionSettingsForm value={{
            weekly_capacity_units: v.weekly_capacity_units ?? null,
            booking_horizon_weeks: v.booking_horizon_weeks ?? 26,
            working_weekdays: v.working_weekdays ?? [1, 2, 3, 4, 5],
          }} />
        </Card>
        <Card title="Days off & public holidays">
          <p className="mb-4 text-sm text-stone">The studio does not work on these days. They are skipped when calculating dispatch dates.</p>
          <AddDaysOffForm />
          <div className="mt-5">
            {(days ?? []).length === 0 ? <p className="text-sm text-stone">No upcoming days off.</p> : (
              <table className={ui.table}>
                <tbody>
                  {(days ?? []).map((d) => (
                    <tr key={d.day}>
                      <td className={ui.td}>{fmtDay(d.day, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</td>
                      <td className={`${ui.td} text-stone`}>{d.label}</td>
                      <td className={`${ui.td} text-right`}><RemoveDayButton day={d.day} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
