"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/server/log";
import { bool, friendlyDbError, i18nFrom, optInt, parseMoney, str, type ActionState } from "@/lib/admin/b-common";
import { CARRIERS } from "@/lib/shipping/carriers";

const uuid = z.string().uuid();

function parseCountries(raw: string): { codes: string[]; invalid: string[] } {
  const parts = raw.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const codes = [...new Set(parts.filter((p) => /^[A-Z]{2}$/.test(p)))];
  return { codes, invalid: parts.filter((p) => !/^[A-Z]{2}$/.test(p)) };
}

export async function saveZone(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("shipping");
  const id = str(form, "zoneId");
  if (id && !uuid.safeParse(id).success) return { ok: false, error: "Invalid zone." };
  const name = str(form, "name");
  const code = str(form, "code").toUpperCase();
  const isRow = bool(form, "isRestOfWorld");
  const { codes, invalid } = parseCountries(str(form, "countries"));
  if (name.length < 2) return { ok: false, error: "Enter a zone name." };
  if (!id && !/^[A-Z0-9_-]{2,20}$/.test(code)) return { ok: false, error: "Zone code: 2–20 letters or numbers, e.g. BALKANS." };
  if (invalid.length) return { ok: false, error: `These are not 2-letter ISO country codes: ${invalid.join(", ")}. Use XK for Kosovo.` };
  if (!isRow && codes.length === 0) return { ok: false, error: "Add at least one country code, or tick “Rest of world”." };
  const sortOrder = optInt(form, "sortOrder");
  if (Number.isNaN(sortOrder)) return { ok: false, error: "Order must be a whole number." };
  const incoterm = str(form, "defaultIncoterm") === "DDP" ? "DDP" : "DAP";
  const db = await createClient();

  // A country may belong to one zone only, otherwise checkout prices would be ambiguous.
  const { data: zones, error: zErr } = await db.from("shipping_zones").select("id, name, countries");
  if (zErr) return { ok: false, error: friendlyDbError(zErr) };
  const clash = (zones ?? [])
    .filter((z) => z.id !== id)
    .flatMap((z) => ((z.countries ?? []) as string[]).filter((c) => codes.includes(c)).map((c) => `${c} (${z.name})`));
  if (clash.length) return { ok: false, error: `Already in another zone: ${clash.join(", ")}. Remove them there first.` };

  const row = {
    name,
    countries: isRow ? [] : codes,
    is_rest_of_world: isRow,
    default_incoterm: incoterm,
    is_active: bool(form, "isActive"),
    sort_order: sortOrder ?? 0,
  };
  const { error } = id ? await db.from("shipping_zones").update(row).eq("id", id) : await db.from("shipping_zones").insert({ ...row, code });
  if (error) {
    return { ok: false, error: error.code === "23505" ? "Only one “rest of world” zone is allowed, and zone codes must be unique." : friendlyDbError(error) };
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: id ? "shipping_zone.update" : "shipping_zone.create", entity: "shipping_zones", entityId: id || code, after: row });
  revalidatePath("/admin/shipping");
  return { ok: true, message: "Zone saved." };
}

const methodSchema = z.object({
  zoneId: uuid,
  code: z.string().regex(/^[a-z0-9_-]{2,30}$/, "Method code: lowercase letters, e.g. standard or express."),
  carrier: z.enum(CARRIERS.map((c) => c.id) as [string, ...string[]], { message: "Choose a carrier." }),
});

export async function saveMethod(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("shipping");
  const id = str(form, "methodId");
  if (id && !uuid.safeParse(id).success) return { ok: false, error: "Invalid method." };
  const parsed = methodSchema.safeParse({ zoneId: str(form, "zoneId"), code: str(form, "code").toLowerCase(), carrier: str(form, "carrier") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const name = i18nFrom(form, "name");
  if (!name.en) return { ok: false, error: "Enter the name customers see (English), e.g. “Express (DHL)”." };

  const price = parseMoney(str(form, "price"));
  const freeOver = parseMoney(str(form, "freeOver"));
  if (Number.isNaN(price) || Number.isNaN(freeOver)) return { ok: false, error: "Prices must be amounts like 25.00" };

  let tiers: { max_grams: number; price_cents: number }[] = [];
  try {
    const raw = JSON.parse(str(form, "weightTiers") || "[]") as { max_kg: string; price: string }[];
    tiers = raw
      .filter((t) => String(t.max_kg ?? "").trim() !== "" || String(t.price ?? "").trim() !== "")
      .map((t) => {
        const kg = Number(String(t.max_kg).replace(",", "."));
        const cents = parseMoney(String(t.price));
        if (!Number.isFinite(kg) || kg <= 0 || cents == null || Number.isNaN(cents)) throw new Error("tier");
        return { max_grams: Math.round(kg * 1000), price_cents: cents };
      })
      .sort((a, b) => a.max_grams - b.max_grams);
  } catch {
    return { ok: false, error: "Each weight tier needs a weight in kg and a price, e.g. 2 kg → 35.00" };
  }
  if (new Set(tiers.map((t) => t.max_grams)).size !== tiers.length) return { ok: false, error: "Two weight tiers have the same weight." };
  if (price == null && tiers.length === 0) {
    return { ok: false, error: "Enter a flat price or at least one weight tier. Methods without a price are never shown at checkout." };
  }

  const minDays = optInt(form, "minDays");
  const maxDays = optInt(form, "maxDays");
  if (Number.isNaN(minDays) || Number.isNaN(maxDays) || (minDays != null && minDays < 0) || (minDays != null && maxDays != null && minDays > maxDays)) {
    return { ok: false, error: "Delivery days must be whole numbers and minimum ≤ maximum." };
  }
  const sortOrder = optInt(form, "sortOrder");
  if (Number.isNaN(sortOrder)) return { ok: false, error: "Order must be a whole number." };
  const incoterm = str(form, "incoterm");
  const row = {
    zone_id: parsed.data.zoneId,
    code: parsed.data.code,
    carrier: parsed.data.carrier,
    name,
    price_cents: price,
    weight_tiers: tiers,
    free_over_cents: freeOver,
    min_delivery_days: minDays,
    max_delivery_days: maxDays ?? minDays,
    incoterm: incoterm === "DAP" || incoterm === "DDP" ? incoterm : null,
    is_active: bool(form, "isActive"),
    sort_order: sortOrder ?? 0,
  };
  const db = await createClient();
  const { error } = id ? await db.from("shipping_methods").update(row).eq("id", id) : await db.from("shipping_methods").insert(row);
  if (error) return { ok: false, error: error.code === "23505" ? "This zone already has a method with that code." : friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: id ? "shipping_method.update" : "shipping_method.create", entity: "shipping_methods", entityId: id || null, after: row });
  revalidatePath("/admin/shipping");
  return { ok: true, message: "Shipping method saved." };
}

export async function deleteMethod(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("shipping");
  const id = str(form, "methodId");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid method." };
  const db = await createClient();
  const { error } = await db.from("shipping_methods").delete().eq("id", id);
  if (error) {
    return { ok: false, error: error.code === "23503" ? "This method is used by existing orders. Untick “Active” instead of deleting it." : friendlyDbError(error) };
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "shipping_method.delete", entity: "shipping_methods", entityId: id });
  revalidatePath("/admin/shipping");
  return { ok: true, message: "Method deleted." };
}
