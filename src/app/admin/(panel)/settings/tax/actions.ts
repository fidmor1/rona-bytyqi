"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/server/log";
import { bool, friendlyDbError, i18nFrom, optInt, parseMoney, str, type ActionState } from "@/lib/admin/b-common";

const uuid = z.string().uuid();

function done(message: string): ActionState {
  revalidatePath("/admin/settings/tax");
  return { ok: true, message };
}

function optPercent(raw: string): number | null | "invalid" {
  const v = raw.trim().replace(",", ".").replace("%", "");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : "invalid";
}

/** Fields that change how much tax a customer pays: editing any of them on an active rule needs a fresh review note. */
const TAX_FIELDS = [
  "scope", "countries", "is_fallback", "incoterm", "vat_rate_percent", "use_country_vat_rates", "prices_include_vat", "vat_applies_to_shipping",
  "duty_rate_percent", "duty_de_minimis_cents", "duty_applies_to_shipping", "ioss_enabled", "ioss_threshold_cents", "ioss_number",
] as const;

const norm = (v: unknown) => (Array.isArray(v) ? [...v].map(String).sort().join(",") : v == null ? "" : String(Number.isFinite(Number(v)) && v !== "" && typeof v !== "boolean" ? Number(v) : v));

export async function saveTaxRule(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const id = str(form, "ruleId");
  if (id && !uuid.safeParse(id).success) return { ok: false, error: "Invalid rule." };
  const code = str(form, "code").toUpperCase();
  if (!id && !/^[A-Z0-9_]{2,40}$/.test(code)) return { ok: false, error: "Rule code: capital letters, numbers and _ only, e.g. EU_IOSS." };
  const name = str(form, "name");
  if (name.length < 3) return { ok: false, error: "Enter a name for the rule." };
  const scope = str(form, "scope") === "domestic" ? "domestic" : "export";
  const isFallback = bool(form, "isFallback");
  const countriesRaw = str(form, "countries").toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const bad = countriesRaw.filter((c) => !/^[A-Z]{2}$/.test(c));
  if (bad.length) return { ok: false, error: `Not 2-letter country codes: ${bad.join(", ")}.` };
  const countries = [...new Set(countriesRaw)];
  if (!isFallback && countries.length === 0) return { ok: false, error: "List the countries this rule applies to, or mark it as the rest-of-world rule." };

  const vat = optPercent(str(form, "vatRate"));
  const duty = optPercent(str(form, "dutyRate"));
  if (vat === "invalid" || duty === "invalid") return { ok: false, error: "Rates must be percentages between 0 and 100, e.g. 18 or 7.7" };
  const deMinimis = parseMoney(str(form, "dutyDeMinimis"));
  const iossThreshold = parseMoney(str(form, "iossThreshold"));
  if (Number.isNaN(deMinimis) || Number.isNaN(iossThreshold)) return { ok: false, error: "Amounts must look like 150.00" };
  const sortOrder = optInt(form, "sortOrder");
  if (Number.isNaN(sortOrder)) return { ok: false, error: "Order must be a whole number." };

  const row = {
    name,
    scope,
    countries: isFallback ? [] : countries,
    is_fallback: isFallback,
    incoterm: str(form, "incoterm") === "DDP" ? "DDP" : "DAP",
    vat_rate_percent: vat,
    use_country_vat_rates: bool(form, "useCountryRates"),
    prices_include_vat: bool(form, "pricesIncludeVat"),
    vat_applies_to_shipping: bool(form, "vatOnShipping"),
    duty_rate_percent: duty,
    duty_de_minimis_cents: deMinimis,
    duty_applies_to_shipping: bool(form, "dutyOnShipping"),
    ioss_enabled: bool(form, "iossEnabled"),
    ioss_threshold_cents: iossThreshold ?? 15000,
    ioss_number: str(form, "iossNumber") || null,
    customer_notice: i18nFrom(form, "notice"),
    sort_order: sortOrder ?? 0,
    is_active: bool(form, "isActive"),
  };

  // Checks that mirror the tax engine, so an active rule can never break checkout.
  if (row.is_active) {
    const vatSource = row.use_country_vat_rates || row.vat_rate_percent != null;
    if (row.scope === "domestic" && !vatSource) return { ok: false, error: "A domestic rule needs a VAT rate (or “use country rates”) before it can be active." };
    if (row.ioss_enabled) {
      if (!vatSource) return { ok: false, error: "IOSS needs a VAT rate — normally “use country rates” with each EU country's rate below." };
      if (!row.ioss_number) return { ok: false, error: "Enter your IOSS number (from your IOSS intermediary) before enabling IOSS." };
    }
    if (row.incoterm === "DDP" && (row.duty_rate_percent == null || !vatSource)) {
      return { ok: false, error: "A DDP rule needs both a duty rate and a VAT rate before it can be active." };
    }
  }

  const db = await createClient();
  let before: Record<string, unknown> | null = null;
  if (id) {
    const { data } = await db.from("tax_rules").select("*").eq("id", id).maybeSingle();
    if (!data) return { ok: false, error: "Rule not found." };
    before = data;
  }

  if (row.is_active && row.use_country_vat_rates && row.countries.length) {
    const { data: rates } = await db.from("tax_country_rates").select("country").in("country", row.countries);
    const have = new Set((rates ?? []).map((r) => r.country as string));
    const missing = row.countries.filter((c) => !have.has(c));
    if (missing.length) return { ok: false, error: `No VAT rate entered yet for: ${missing.join(", ")}. Add them under “VAT rates by country” first.` };
  }

  const activating = row.is_active && !before?.is_active;
  const changedWhileActive = row.is_active && before?.is_active && TAX_FIELDS.some((k) => norm(before![k]) !== norm((row as Record<string, unknown>)[k]));
  const note = str(form, "reviewNote");
  const extra: Record<string, unknown> = {};
  if (activating || changedWhileActive) {
    if (note.length < 10) {
      return {
        ok: false,
        error: "To activate or change an active tax rule, write a review note: who checked these rates and when (e.g. “Checked with accountant A. Krasniqi on 3 Dec 2026”).",
      };
    }
    extra.reviewed_at = new Date().toISOString();
    extra.reviewed_note = `${note.slice(0, 1000)} — confirmed by ${session.email}`;
  } else if (note.length >= 10) {
    extra.reviewed_at = new Date().toISOString();
    extra.reviewed_note = `${note.slice(0, 1000)} — confirmed by ${session.email}`;
  }

  const res = id
    ? await db.from("tax_rules").update({ ...row, ...extra }).eq("id", id)
    : await db.from("tax_rules").insert({ ...row, ...extra, code });
  if (res.error) return { ok: false, error: res.error.code === "23505" ? "A rule with this code already exists." : friendlyDbError(res.error) };
  await audit({
    actorId: session.userId, actorLabel: session.email, action: id ? (activating ? "tax_rule.activate" : "tax_rule.update") : "tax_rule.create",
    entity: "tax_rules", entityId: id || code, before, after: { ...row, ...extra },
  });
  return done(row.is_active ? "Rule saved and active — checkout now uses it." : "Rule saved (inactive — checkout does not use it).");
}

export async function saveCountryRate(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const country = str(form, "country").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return { ok: false, error: "Country must be a 2-letter code, e.g. DE." };
  const rate = optPercent(str(form, "rate"));
  if (rate == null || rate === "invalid") return { ok: false, error: "Enter the standard VAT rate in %, e.g. 19" };
  const source = str(form, "source");
  if (source.length < 3) return { ok: false, error: "Say where the rate comes from (e.g. “EU Commission VAT rates, Dec 2026” or your accountant)." };
  const db = await createClient();
  const { data: before } = await db.from("tax_country_rates").select("*").eq("country", country).maybeSingle();
  const row = { country, vat_rate_percent: rate, source: source.slice(0, 300), updated_at: new Date().toISOString() };
  const { error } = await db.from("tax_country_rates").upsert(row);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "tax_country_rate.save", entity: "tax_country_rates", entityId: country, before, after: row });
  return done(`${country} VAT rate saved.`);
}

export async function deleteCountryRate(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const country = str(form, "country").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return { ok: false, error: "Invalid country." };
  const db = await createClient();
  const { data: active } = await db.from("tax_rules").select("code, countries").eq("is_active", true).eq("use_country_vat_rates", true);
  const usedBy = (active ?? []).filter((r) => (r.countries as string[]).includes(country)).map((r) => r.code);
  if (usedBy.length) return { ok: false, error: `Used by active rule ${usedBy.join(", ")}. Deactivate the rule first.` };
  const { error } = await db.from("tax_country_rates").delete().eq("country", country);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "tax_country_rate.delete", entity: "tax_country_rates", entityId: country });
  return done(`${country} removed.`);
}
