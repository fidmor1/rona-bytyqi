import "server-only";
import { publicEnv } from "@/lib/env";
import type { I18nText } from "@/lib/i18n/config";

/* Helpers shared by the catalogue admin (products, categories, inventory). */

export type ActionResult<T = unknown> = { ok: boolean; error?: string; message?: string; data?: T };

export const ok = <T,>(message?: string, data?: T): ActionResult<T> => ({ ok: true, message, data });
export const fail = (error: string): ActionResult<never> => ({ ok: false, error });

export function publicUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  return `${publicEnv.supabaseUrl}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Smallest rendition URL for thumbnails (falls back to the main path). */
export function thumbUrl(img: { storage_path: string; renditions?: Record<string, string> | null } | null | undefined, prefer = 640): string | null {
  if (!img) return null;
  const r = img.renditions ?? {};
  const widths = Object.keys(r).map(Number).sort((a, b) => a - b);
  const pick = widths.find((w) => w >= prefer) ?? widths[widths.length - 1];
  return publicUrl("product-images", pick ? r[String(pick)] : img.storage_path);
}

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ë/gi, "e")
    .replace(/ç/gi, "c")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "item";
}

/** "1.250,50" | "1,250.50" | "1250.5" | "€ 990" -> cents. Returns null for empty, NaN for invalid. */
export function parseEuros(raw: FormDataEntryValue | null | undefined): number | null {
  const s = String(raw ?? "").replace(/[€\s]/g, "").trim();
  if (s === "") return null;
  let norm = s;
  if (s.includes(",") && s.includes(".")) {
    norm = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    norm = /,\d{1,2}$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, "");
  }
  const n = Number(norm);
  if (!Number.isFinite(n) || n < 0) return Number.NaN;
  return Math.round(n * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}

export function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

export function optStr(form: FormData, key: string): string | null {
  const v = str(form, key);
  return v === "" ? null : v;
}

export function int(form: FormData, key: string): number | null {
  const v = str(form, key);
  if (v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : Number.NaN;
}

export function bool(form: FormData, key: string): boolean {
  const v = form.get(key);
  return v === "on" || v === "true" || v === "1";
}

/** Reads `${key}_en` / `${key}_sq` into a translatable object. */
export function i18n(form: FormData, key: string): I18nText {
  const out: I18nText = {};
  for (const l of ["en", "sq"]) {
    const v = str(form, `${key}_${l}`);
    if (v) out[l] = v;
  }
  return out;
}

/** Short code used in SKUs: "Champagne Gold" -> "CHA", "XL" -> "XL". */
export function skuCode(value: string, len = 3): string {
  const clean = value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
  return clean.slice(0, len) || "X";
}

export function baseSkuFromName(name: string): string {
  const words = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").trim().split(/\s+/);
  const core = words.slice(0, 3).map((w) => w.slice(0, 5)).join("-") || "DRESS";
  return `RB-${core}`.slice(0, 40);
}

/** Variant SKUs for a sizes × colours matrix, unique within the product. */
export function variantSkus(productSku: string, combos: { size: string; color: string }[], taken: Set<string> = new Set()): string[] {
  return combos.map(({ size, color }) => {
    const base = `${productSku}-${skuCode(size, 4)}-${skuCode(color)}`.slice(0, 76);
    let sku = base;
    let i = 2;
    while (taken.has(sku)) sku = `${base}${i++}`;
    taken.add(sku);
    return sku;
  });
}

export const STANDARD_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

export function friendlyDbError(message: string | undefined): string {
  if (!message) return "Something went wrong. Please try again.";
  if (/duplicate key.*slug/i.test(message)) return "That web address (slug) is already used by another item.";
  if (/duplicate key.*sku/i.test(message)) return "That SKU is already used. Each SKU must be unique.";
  if (/products_sale_lt_price/.test(message)) return "The sale price must be lower than the regular price.";
  if (/products_mto_requires_production_time/.test(message)) return "Made-to-order dresses need a production time (maximum days) before they can be published.";
  if (/product_variants_product_id_size_color_key/.test(message)) return "That size and colour combination already exists.";
  if (/append-only/.test(message)) return "This item has stock history and cannot be deleted. Archive or disable it instead.";
  if (/row-level security/i.test(message)) return "Your role does not allow this change.";
  return message;
}
