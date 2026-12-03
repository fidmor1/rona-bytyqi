"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { audit } from "@/lib/server/log";
import { bool, friendlyDbError, i18nFrom, optInt, str, type ActionState } from "@/lib/admin/b-common";
import { getAdapter } from "@/lib/payments/registry";

export async function savePaymentMethod(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings"); // payment configuration is super-admin only
  const code = str(form, "code");
  const db = createServiceClient();
  const { data: m } = await db.from("payment_methods").select("*").eq("code", code).single();
  if (!m) return { ok: false, error: "Unknown payment method." };

  const enable = bool(form, "isEnabled");
  const minutes = optInt(form, "reservationMinutes");
  const currency = str(form, "chargeCurrency").toUpperCase();
  const instructions = i18nFrom(form, "instructions");
  if (minutes == null || Number.isNaN(minutes) || minutes < 5 || minutes > 20160) return { ok: false, error: "Reservation window must be between 5 minutes and 14 days (20160 minutes)." };
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "Charge currency must be a 3-letter code such as EUR." };

  if (enable) {
    let configured = false;
    let missing: string[] = [];
    try {
      const d = getAdapter(m.adapter).describe();
      configured = d.configured;
      missing = d.missing;
    } catch (e) {
      missing = [e instanceof Error ? e.message : "adapter unavailable"];
    }
    if (!configured) return { ok: false, error: `This method cannot be enabled yet. Missing: ${missing.join(", ")}.` };
    if (m.kind === "manual_transfer" && !instructions.en) {
      return { ok: false, error: "Enter the approved receiving instructions (English at least) before enabling this method." };
    }
  }

  const patch = {
    is_enabled: enable,
    display_name: i18nFrom(form, "displayName"),
    description: i18nFrom(form, "description"),
    instructions,
    reservation_minutes: minutes,
    charge_currency: currency,
  };
  if (!patch.display_name.en) return { ok: false, error: "Display name (English) is required." };
  const { error } = await db.from("payment_methods").update(patch).eq("code", code);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "payment_method.update", entity: "payment_methods", entityId: code, before: m, after: patch });
  revalidatePath("/admin/payments/methods");
  return { ok: true, message: enable ? "Saved — this method is now offered at checkout." : "Saved — this method is not offered at checkout." };
}
