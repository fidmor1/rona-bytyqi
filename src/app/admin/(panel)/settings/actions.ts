"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/server/log";
import { bool, friendlyDbError, optInt, str, type ActionState } from "@/lib/admin/b-common";

type Parsed = { value: Record<string, unknown> } | { error: string };

const country = (v: string) => /^[A-Z]{2}$/.test(v);
const email = z.string().email();

const SECTIONS: Record<string, (form: FormData) => Parsed> = {
  store(form) {
    const name = str(form, "name");
    if (name.length < 2) return { error: "Enter the store name." };
    const support = str(form, "support_email");
    if (support && !email.safeParse(support).success) return { error: "The support e-mail address is not valid." };
    const origin = str(form, "origin_country").toUpperCase();
    if (!country(origin)) return { error: "Origin country must be a 2-letter code (XK for Kosovo)." };
    const instagram = str(form, "instagram").replace(/^@/, "");
    return {
      value: {
        name,
        tagline: { en: str(form, "tagline_en"), sq: str(form, "tagline_sq") },
        support_email: support,
        phone: str(form, "phone"),
        whatsapp: str(form, "whatsapp").replace(/[^\d+]/g, ""),
        instagram,
        origin_country: origin,
      },
    };
  },
  legal(form) {
    const c = str(form, "country").toUpperCase();
    if (c && !country(c)) return { error: "Country must be a 2-letter code (XK for Kosovo)." };
    const keys = ["company_name", "registration_number", "fiscal_number", "vat_number", "address_line1", "address_line2", "city", "postal_code", "eori_number"];
    const value: Record<string, unknown> = Object.fromEntries(keys.map((k) => [k, str(form, k).slice(0, 300)]));
    value.country = c;
    value.bank_details = str(form, "bank_details").slice(0, 2000);
    return { value };
  },
  fulfilment(form) {
    const min = optInt(form, "dispatch_days_min");
    const max = optInt(form, "dispatch_days_max");
    if (Number.isNaN(min) || Number.isNaN(max) || (min != null && min < 0) || (min != null && max != null && min > max)) {
      return { error: "Dispatch days must be whole numbers and minimum ≤ maximum." };
    }
    return { value: { dispatch_days_min: min, dispatch_days_max: max ?? min } };
  },
  returns(form) {
    const days = optInt(form, "window_days");
    if (Number.isNaN(days) || (days != null && (days < 0 || days > 365))) return { error: "Return window must be a number of days (0–365), or empty." };
    const mto = str(form, "made_to_order_returnable");
    return { value: { window_days: days, made_to_order_returnable: mto === "yes" ? true : mto === "no" ? false : null } };
  },
  checkout(form) {
    const c = str(form, "default_country").toUpperCase();
    if (!country(c)) return { error: "Default country must be a 2-letter code, e.g. DE." };
    return {
      value: {
        guest_checkout: bool(form, "guest_checkout"),
        collect_abandoned_carts: bool(form, "collect_abandoned_carts"),
        terms_required: bool(form, "terms_required"),
        default_country: c,
      },
    };
  },
  analytics(form) {
    const ga = str(form, "ga4_measurement_id").toUpperCase();
    if (ga && !/^G-[A-Z0-9]{4,20}$/.test(ga)) return { error: "Google Analytics ID looks like G-XXXXXXXXXX." };
    const pixel = str(form, "meta_pixel_id");
    if (pixel && !/^\d{6,20}$/.test(pixel)) return { error: "Meta Pixel ID is a number, e.g. 123456789012345." };
    let sc = str(form, "search_console_verification");
    const m = /content=["']([^"']+)["']/.exec(sc);
    if (m) sc = m[1];
    if (sc && !/^[A-Za-z0-9_-]{10,100}$/.test(sc)) return { error: "Paste only the verification code from Google Search Console (or the whole meta tag)." };
    return { value: { ga4_measurement_id: ga, meta_pixel_id: pixel, search_console_verification: sc } };
  },
};

export async function saveSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const section = str(form, "section");
  const parse = SECTIONS[section];
  if (!parse) return { ok: false, error: "Unknown settings section." };
  const parsed = parse(form);
  if ("error" in parsed) return { ok: false, error: parsed.error };

  const db = await createClient();
  const { data: current } = await db.from("store_settings").select("value").eq("key", section).maybeSingle();
  const before = (current?.value ?? {}) as Record<string, unknown>;
  const value = { ...before, ...parsed.value };
  const { error } = await db.from("store_settings").upsert({ key: section, value, updated_by: session.userId });
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "settings.update", entity: "store_settings", entityId: section, before, after: value });
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}
