"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { fail, int, ok, str, type ActionResult } from "@/lib/admin/catalog";
import { svc } from "@/lib/admin/a-db";
import { parseDbError } from "@/lib/server/db-errors";
import { audit } from "@/lib/server/log";
import { createClient } from "@/lib/supabase/server";

const AREA = "production";
const STATUSES = ["awaiting_production", "cutting", "sewing", "finishing", "quality_control", "ready_for_dispatch", "shipped", "completed"] as const;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function dbMessage(e: { message?: string }): string {
  const m = e.message ?? "";
  if (m.includes("RB_NOT_PAID")) return "Production cannot start before the payment is confirmed.";
  if (m.includes("RB_INVALID_TRANSITION")) return "To cancel a piece, cancel the order from the Orders page.";
  const be = parseDbError(e);
  if (be) return be.detail || be.code;
  return m || "Something went wrong.";
}

export async function setJobStatus(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const id = str(form, "job_id");
  const status = str(form, "status");
  const note = str(form, "note").slice(0, 500);
  if (!z.string().uuid().safeParse(id).success) return fail("Invalid job.");
  if (!(STATUSES as readonly string[]).includes(status)) return fail("Choose a status.");
  const { data, error } = await svc().rpc("rb_set_production_status", {
    p_job_id: id, p_status: status, p_note: note || null, p_actor: session.userId, p_actor_label: session.email,
  });
  if (error) return fail(dbMessage(error));
  revalidatePath("/admin/production");
  revalidatePath("/admin/orders", "layout");
  return ok((data as { status?: string } | null)?.status === "unchanged" ? "Already in this stage." : "Stage updated.");
}

export async function updateJob(_p: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const id = str(form, "job_id");
  if (!z.string().uuid().safeParse(id).success) return fail("Invalid job.");
  const db = await createClient();
  const { error } = await db.from("production_jobs").update({
    assigned_to: str(form, "assigned_to").slice(0, 120) || null,
    production_notes: str(form, "production_notes").slice(0, 5000) || null,
  }).eq("id", id);
  if (error) return fail(dbMessage(error));
  revalidatePath("/admin/production");
  return ok("Saved.");
}

/** Per-week capacity override. production_weeks rows may not exist yet, so this upserts via the service role. */
export async function saveWeek(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const week = str(form, "week_start");
  if (!isoDate.safeParse(week).success || new Date(`${week}T00:00:00Z`).getUTCDay() !== 1) return fail("Invalid week.");
  const raw = str(form, "capacity_units");
  const cap = raw === "" ? null : int(form, "capacity_units");
  if (cap !== null && (Number.isNaN(cap) || cap < 0 || cap > 10000)) return fail("Capacity must be a whole number (0 or more), or empty to use the default.");
  const note = str(form, "note").slice(0, 300) || null;
  const db = svc();
  const { data: before } = await db.from("production_weeks").select("capacity_units, used_units, note").eq("week_start", week).maybeSingle();
  const { error } = await db.from("production_weeks").upsert({ week_start: week, capacity_units: cap, note }, { onConflict: "week_start" });
  if (error) return fail(dbMessage(error));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "production_week.update", entity: "production_weeks", entityId: week, before, after: { capacity_units: cap, note } });
  revalidatePath("/admin/production", "layout");
  revalidatePath("/", "layout");
  if (cap !== null && before && cap < before.used_units) return ok(`Saved. Note: ${before.used_units} pieces are already booked this week — existing orders keep their dates.`);
  return ok("Week saved.");
}

const settingsSchema = z.object({
  weekly_capacity_units: z.number().int().min(0).max(10000).nullable(),
  booking_horizon_weeks: z.number().int().min(1).max(104),
  working_weekdays: z.array(z.number().int().min(1).max(7)).min(1, "Choose at least one working day."),
});

/** store_settings is super-admin-only under RLS; production managers may edit the 'production' key here (service role + audit). */
export async function saveProductionSettings(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const capRaw = str(form, "weekly_capacity_units");
  const parsed = settingsSchema.safeParse({
    weekly_capacity_units: capRaw === "" ? null : Number(capRaw),
    booking_horizon_weeks: Number(str(form, "booking_horizon_weeks")),
    working_weekdays: form.getAll("working_weekdays").map((v) => Number(v)).filter((n) => Number.isInteger(n)).sort(),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the values.");
  const db = svc();
  const { data: before } = await db.from("store_settings").select("value").eq("key", "production").maybeSingle();
  const value = { ...((before?.value as Record<string, unknown>) ?? {}), ...parsed.data };
  const { error } = await db.from("store_settings").upsert({ key: "production", value }, { onConflict: "key" });
  if (error) return fail(dbMessage(error));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "settings.production", entity: "store_settings", entityId: "production", before: before?.value, after: value });
  revalidatePath("/", "layout");
  return ok("Production settings saved. New orders use these values; existing orders keep their dates.");
}

export async function addNonWorkingDay(_p: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const from = str(form, "day");
  const to = str(form, "to") || from;
  const label = str(form, "label").slice(0, 120);
  if (!isoDate.safeParse(from).success || !isoDate.safeParse(to).success || to < from) return fail("Choose a valid date (or date range).");
  const days: { day: string; label: string }[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`) && days.length < 60; d.setUTCDate(d.getUTCDate() + 1)) {
    days.push({ day: d.toISOString().slice(0, 10), label });
  }
  const db = await createClient();
  const { error } = await db.from("non_working_days").upsert(days, { onConflict: "day" });
  if (error) return fail(dbMessage(error));
  revalidatePath("/admin/production", "layout");
  revalidatePath("/", "layout");
  return ok(days.length === 1 ? "Day added." : `${days.length} days added.`);
}

export async function deleteNonWorkingDay(_p: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const day = str(form, "day");
  if (!isoDate.safeParse(day).success) return fail("Invalid date.");
  const db = await createClient();
  const { error } = await db.from("non_working_days").delete().eq("day", day);
  if (error) return fail(dbMessage(error));
  revalidatePath("/admin/production", "layout");
  revalidatePath("/", "layout");
  return ok("Removed.");
}
