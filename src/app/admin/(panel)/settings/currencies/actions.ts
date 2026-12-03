"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { audit, logError } from "@/lib/server/log";
import { syncEcbRates } from "@/lib/fx";
import { bool, friendlyDbError, str, type ActionState } from "@/lib/admin/b-common";
import { SUPPORTED_CURRENCIES } from "@/lib/admin/b-currencies";

const SUPPORTED = SUPPORTED_CURRENCIES;

function done(message: string): ActionState {
  revalidatePath("/admin/settings/currencies");
  revalidatePath("/", "layout");
  return { ok: true, message };
}

export async function saveCurrencySettings(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const display = ["EUR", ...form.getAll("display").map(String).filter((c) => SUPPORTED.includes(c))];
  const db = await createClient();
  const { data: current } = await db.from("store_settings").select("value").eq("key", "currencies").maybeSingle();
  const value = { ...((current?.value ?? {}) as object), base: "EUR", display, auto_convert: bool(form, "auto_convert") };
  const { error } = await db.from("store_settings").upsert({ key: "currencies", value, updated_by: session.userId });
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "settings.update", entity: "store_settings", entityId: "currencies", before: current?.value, after: value });
  return done("Currency settings saved.");
}

export async function syncRates(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  void form;
  const db = await createClient();
  const { data: cur } = await db.from("store_settings").select("value").eq("key", "currencies").maybeSingle();
  const display = (((cur?.value ?? {}) as { display?: string[] }).display ?? []).filter((c) => c !== "EUR");
  const wanted = [...new Set([...display, "USD", "GBP", "CHF"])];
  try {
    const { updated, skipped } = await syncEcbRates(wanted);
    await audit({ actorId: session.userId, actorLabel: session.email, action: "fx.sync", entity: "exchange_rates", after: { updated, skipped } });
    return done(`Updated from the European Central Bank: ${updated.join(", ") || "none"}.${skipped.length ? ` Not changed: ${skipped.join(", ")} (manual rate or not published by the ECB).` : ""}`);
  } catch (e) {
    await logError("admin.fx.sync", e, {});
    return { ok: false, error: "Could not reach the European Central Bank right now. Try again later or enter a manual rate." };
  }
}

export async function saveRate(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const currency = str(form, "currency").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || currency === "EUR") return { ok: false, error: "Choose a currency." };
  const manual = bool(form, "isManual");
  const db = await createClient();
  if (!manual) {
    const { error } = await db.from("exchange_rates").update({ is_manual: false }).eq("currency", currency);
    if (error) return { ok: false, error: friendlyDbError(error) };
    await audit({ actorId: session.userId, actorLabel: session.email, action: "fx.unlock", entity: "exchange_rates", entityId: currency });
    return done(`${currency} will follow the European Central Bank again from the next sync.`);
  }
  const rate = Number(str(form, "rate").replace(",", "."));
  if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) return { ok: false, error: "Enter how much 1 EUR is worth in this currency, e.g. 1.0850" };
  const { data: before } = await db.from("exchange_rates").select("*").eq("currency", currency).maybeSingle();
  const row = { currency, rate, source: "manual", is_manual: true, updated_at: new Date().toISOString() };
  const { error } = await db.from("exchange_rates").upsert(row);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "fx.manual", entity: "exchange_rates", entityId: currency, before, after: row });
  return done(`${currency} rate saved and locked (the ECB sync will not change it).`);
}
