"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, type AdminSession } from "@/lib/auth/admin";
import {
  baseSkuFromName, bool, fail, friendlyDbError, i18n, int, ok, optStr, parseEuros, slugify, str, variantSkus,
  type ActionResult,
} from "@/lib/admin/catalog";
import { addProductImage, copyProductImageFiles, deleteProductImageFiles, ImageError } from "@/lib/admin/images";
import { audit, logError } from "@/lib/server/log";
import { createClient } from "@/lib/supabase/server";
import { svc as createServiceClient } from "@/lib/admin/a-db";
import type { ProductStatus } from "@/lib/types";

const AREA = "products";
const uuid = z.string().uuid();

function refresh(productId?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/admin/products");
  if (productId) revalidatePath(`/admin/products/${productId}`);
}

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  const db = await createClient();
  const root = slugify(base);
  const { data } = await db.from("products").select("id, slug").like("slug", `${root}%`);
  const taken = new Set((data ?? []).filter((r) => r.id !== excludeId).map((r) => r.slug as string));
  if (!taken.has(root)) return root;
  let i = 2;
  while (taken.has(`${root}-${i}`)) i++;
  return `${root}-${i}`;
}

async function uniqueSku(base: string): Promise<string> {
  const db = await createClient();
  const { data } = await db.from("products").select("sku").like("sku", `${base}%`);
  const taken = new Set((data ?? []).map((r) => r.sku as string));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/** Problems that prevent publishing (shown to the owner in plain words). */
async function publishProblems(productId: string): Promise<string[]> {
  const db = await createClient();
  const { data: p } = await db.from("products").select("name, fulfilment_type, production_days_max, price_cents").eq("id", productId).single();
  if (!p) return ["Product not found."];
  const problems: string[] = [];
  if (!p.name?.en) problems.push("an English name");
  if (p.fulfilment_type === "made_to_order" && p.production_days_max == null) problems.push("a production time (maximum working days)");
  const { count } = await db.from("product_variants").select("id", { count: "exact", head: true }).eq("product_id", productId).eq("is_active", true);
  if (!count) problems.push("at least one active size/colour");
  if (!p.price_cents) problems.push("a price");
  return problems;
}

async function setStatus(session: AdminSession, productId: string, status: ProductStatus): Promise<ActionResult> {
  if (status === "published") {
    const problems = await publishProblems(productId);
    if (problems.length) return fail(`Before publishing, please add ${problems.join(", ")}.`);
  }
  const db = await createClient();
  const { error } = await db.from("products").update({ status }).eq("id", productId);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: `product.${status}`, entity: "products", entityId: productId });
  return ok(status === "published" ? "Published — the dress is now live." : `Status changed to ${status}.`);
}

/* ------------------------------------------------------------------ */
/* Create (fast form)                                                  */
/* ------------------------------------------------------------------ */

const createSchema = z.object({
  name_en: z.string().min(2, "Please enter the dress name.").max(140),
  fulfilment_type: z.enum(["ready_to_ship", "made_to_order"]),
  sizes: z.array(z.string().trim().min(1).max(20)).min(1, "Choose at least one size.").max(30),
  colors: z.array(z.object({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional() }))
    .min(1, "Add at least one colour.").max(20),
  stock: z.record(z.string(), z.number().int().min(0).max(10000)).default({}),
});

export async function createProduct(form: FormData): Promise<ActionResult<{ id: string }>> {
  const session = await requireAdmin(AREA);
  let sizes: unknown, colors: unknown, stock: unknown;
  try {
    sizes = JSON.parse(str(form, "sizes") || "[]");
    colors = JSON.parse(str(form, "colors") || "[]");
    stock = JSON.parse(str(form, "stock") || "{}");
  } catch {
    return fail("Invalid sizes or colours.");
  }
  const parsed = createSchema.safeParse({ name_en: str(form, "name_en"), fulfilment_type: str(form, "fulfilment_type"), sizes, colors, stock });
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const input = parsed.data;

  const price = parseEuros(form.get("price"));
  const sale = parseEuros(form.get("sale_price"));
  if (price == null || Number.isNaN(price) || price <= 0) return fail("Please enter a valid price in euros.");
  if (sale != null && (Number.isNaN(sale) || sale >= price)) return fail("The sale price must be lower than the regular price.");

  const mto = input.fulfilment_type === "made_to_order";
  const prodMin = int(form, "production_days_min");
  const prodMax = int(form, "production_days_max");
  const dispMin = int(form, "dispatch_days_min");
  const dispMax = int(form, "dispatch_days_max");
  const units = int(form, "production_units") ?? 1;
  for (const v of [prodMin, prodMax, dispMin, dispMax, units]) if (Number.isNaN(v as number)) return fail("Days and units must be whole numbers.");
  if (mto && prodMax == null) return fail("Please enter the production time (maximum working days) for a made-to-order dress.");
  if (prodMin != null && prodMax != null && prodMin > prodMax) return fail("Production minimum days cannot exceed the maximum.");
  if (dispMin != null && dispMax != null && dispMin > dispMax) return fail("Dispatch minimum days cannot exceed the maximum.");

  const sizesU = [...new Set(input.sizes)];
  const colorsU = input.colors.filter((c, i, a) => a.findIndex((x) => x.name.toLowerCase() === c.name.toLowerCase()) === i);

  const db = await createClient();
  const slug = await uniqueSlug(input.name_en);
  const sku = await uniqueSku(baseSkuFromName(input.name_en));
  const categoryId = optStr(form, "category_id");

  const { data: product, error } = await db.from("products").insert({
    slug,
    sku,
    name: i18n(form, "name"),
    description: i18n(form, "description"),
    category_id: categoryId && uuid.safeParse(categoryId).success ? categoryId : null,
    fulfilment_type: input.fulfilment_type,
    status: "draft",
    price_cents: price,
    sale_price_cents: sale,
    dispatch_days_min: mto ? null : dispMin,
    dispatch_days_max: mto ? null : dispMax,
    production_days_min: mto ? prodMin : null,
    production_days_max: mto ? prodMax : null,
    production_units: mto ? Math.max(1, units ?? 1) : 1,
    allows_custom_measurements: mto && bool(form, "allows_custom_measurements"),
    is_new_arrival: bool(form, "is_new_arrival"),
    country_of_manufacture: "XK",
    created_by: session.userId,
  }).select("id, sku").single();
  if (error || !product) return fail(friendlyDbError(error?.message));

  const combos = sizesU.flatMap((size) => colorsU.map((c) => ({ size, color: c.name, hex: c.hex ?? null })));
  const skus = variantSkus(product.sku, combos);
  const { data: variants, error: vErr } = await db.from("product_variants").insert(
    combos.map((c, i) => ({
      product_id: product.id, sku: skus[i], size: c.size, color: c.color, color_hex: c.hex,
      sort_order: sizesU.indexOf(c.size) * 100 + colorsU.findIndex((x) => x.name === c.color),
    })),
  ).select("id, size, color");
  if (vErr) return fail(`Dress saved, but sizes/colours could not be created: ${friendlyDbError(vErr.message)}`);

  if (!mto) {
    const svc = createServiceClient();
    for (const v of variants ?? []) {
      const qty = input.stock[`${v.size}|${v.color}`] ?? 0;
      if (qty > 0) {
        const { error: sErr } = await svc.rpc("rb_set_inventory_count", {
          p_variant: v.id, p_location: null, p_count: qty, p_note: "Opening stock", p_actor: session.userId, p_actor_label: session.email,
        });
        if (sErr) await logError("admin.product.opening_stock", sErr, { variant: v.id });
      }
    }
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "product.create", entity: "products", entityId: product.id });
  refresh(product.id);
  return ok("Dress created.", { id: product.id });
}

export async function publishProduct(productId: string): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  if (!uuid.safeParse(productId).success) return fail("Invalid product.");
  const r = await setStatus(session, productId, "published");
  refresh(productId);
  return r;
}

/* ------------------------------------------------------------------ */
/* Update (full edit form)                                             */
/* ------------------------------------------------------------------ */

export async function updateProduct(_prev: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return fail("Invalid product.");

  const name = i18n(form, "name");
  if (!name.en) return fail("The English name is required.");
  const price = parseEuros(form.get("price"));
  const sale = parseEuros(form.get("sale_price"));
  if (price == null || Number.isNaN(price)) return fail("Please enter a valid price.");
  if (sale != null && (Number.isNaN(sale) || sale >= price)) return fail("The sale price must be lower than the regular price.");

  const slugIn = slugify(str(form, "slug") || name.en);
  const sku = str(form, "sku").toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,63}$/.test(sku)) return fail("SKU may contain letters, numbers, dashes and underscores (2–64 characters).");
  const hs = optStr(form, "hs_code")?.replace(/[\s.]/g, "") ?? null;
  if (hs && !/^[0-9]{6,10}$/.test(hs)) return fail("HS tariff code must be 6–10 digits.");
  const country = optStr(form, "country_of_manufacture")?.toUpperCase() ?? null;
  if (country && !/^[A-Z]{2}$/.test(country)) return fail("Country of manufacture must be a 2-letter code (e.g. XK).");

  const nums: Record<string, number | null> = {};
  for (const k of ["dispatch_days_min", "dispatch_days_max", "production_days_min", "production_days_max", "production_units", "weight_grams", "sort_order"]) {
    const v = int(form, k);
    if (Number.isNaN(v as number)) return fail(`"${k.replace(/_/g, " ")}" must be a whole number.`);
    nums[k] = v;
  }
  const dims: Record<string, number | null> = {};
  for (const k of ["package_length_cm", "package_width_cm", "package_height_cm"]) {
    const v = str(form, k).replace(",", ".");
    const n = v === "" ? null : Number(v);
    if (n != null && (!Number.isFinite(n) || n <= 0)) return fail("Package dimensions must be positive numbers.");
    dims[k] = n;
  }
  const status = str(form, "status") as ProductStatus;
  if (!["draft", "published", "unpublished", "archived"].includes(status)) return fail("Invalid status.");
  const fulfilment = str(form, "fulfilment_type");
  if (!["ready_to_ship", "made_to_order"].includes(fulfilment)) return fail("Invalid fulfilment type.");
  if (status === "published" && fulfilment === "made_to_order" && nums.production_days_max == null) {
    return fail("Made-to-order dresses need a production time (maximum working days) before they can be published.");
  }

  const db = await createClient();
  const slug = await uniqueSlug(slugIn, id);
  const categoryId = optStr(form, "category_id");
  const sizeGuideId = optStr(form, "size_guide_id");
  const { data: before } = await db.from("products").select("status").eq("id", id).single();

  const { error } = await db.from("products").update({
    name, slug, sku,
    description: i18n(form, "description"),
    category_id: categoryId && uuid.safeParse(categoryId).success ? categoryId : null,
    size_guide_id: sizeGuideId && uuid.safeParse(sizeGuideId).success ? sizeGuideId : null,
    fulfilment_type: fulfilment,
    price_cents: price,
    sale_price_cents: sale,
    fabric: i18n(form, "fabric"),
    material: i18n(form, "material"),
    care: i18n(form, "care"),
    measurements: i18n(form, "measurements"),
    weight_grams: nums.weight_grams,
    ...dims,
    country_of_manufacture: country,
    hs_code: hs,
    customs_description: optStr(form, "customs_description"),
    dispatch_days_min: nums.dispatch_days_min,
    dispatch_days_max: nums.dispatch_days_max,
    production_days_min: nums.production_days_min,
    production_days_max: nums.production_days_max,
    production_units: Math.max(1, nums.production_units ?? 1),
    allows_custom_measurements: bool(form, "allows_custom_measurements"),
    is_featured: bool(form, "is_featured"),
    is_bestseller: bool(form, "is_bestseller"),
    is_new_arrival: bool(form, "is_new_arrival"),
    sort_order: nums.sort_order ?? 0,
    seo_title: i18n(form, "seo_title"),
    seo_description: i18n(form, "seo_description"),
  }).eq("id", id);
  if (error) return fail(friendlyDbError(error.message));

  // Regional prices: explicit prices override FX conversion for that currency.
  for (const cur of ["USD", "GBP", "CHF"]) {
    const p = parseEuros(form.get(`price_${cur}`));
    const s = parseEuros(form.get(`sale_${cur}`));
    if (p == null) {
      await db.from("product_prices").delete().eq("product_id", id).eq("currency", cur);
      continue;
    }
    if (Number.isNaN(p) || (s != null && (Number.isNaN(s) || s >= p))) return fail(`Check the ${cur} prices (sale must be lower than regular).`);
    const { error: pErr } = await db.from("product_prices").upsert({ product_id: id, currency: cur, price_cents: p, sale_price_cents: s, updated_at: new Date().toISOString() });
    if (pErr) return fail(friendlyDbError(pErr.message));
  }

  // Collections
  const collections = form.getAll("collections").map(String).filter((c) => uuid.safeParse(c).success);
  await db.from("product_collections").delete().eq("product_id", id);
  if (collections.length) {
    const { error: cErr } = await db.from("product_collections").insert(collections.map((c) => ({ product_id: id, collection_id: c })));
    if (cErr) return fail(friendlyDbError(cErr.message));
  }

  if (before?.status !== status) {
    const r = await setStatus(session, id, status);
    if (!r.ok) {
      refresh(id);
      return fail(`Details saved, but the status was not changed: ${r.error}`);
    }
  }
  refresh(id);
  return ok("Changes saved — the website is updated.");
}

export async function changeStatus(_prev: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const id = str(form, "id");
  const status = str(form, "status") as ProductStatus;
  if (!uuid.safeParse(id).success || !["draft", "published", "unpublished", "archived"].includes(status)) return fail("Invalid request.");
  const r = await setStatus(session, id, status);
  refresh(id);
  return r;
}

/* ------------------------------------------------------------------ */
/* Duplicate / delete                                                  */
/* ------------------------------------------------------------------ */

export async function duplicateProduct(productId: string): Promise<ActionResult<{ id: string }>> {
  const session = await requireAdmin(AREA);
  if (!uuid.safeParse(productId).success) return fail("Invalid product.");
  const db = await createClient();
  const { data: src } = await db.from("products").select("*").eq("id", productId).single();
  if (!src) return fail("Product not found.");

  const copyName = { ...src.name, en: `${src.name.en} (copy)` };
  const {
    id: _id, created_at: _c, updated_at: _u, published_at: _p, search_vector: _s, units_sold: _us, ...rest
  } = src;
  void _id; void _c; void _u; void _p; void _s; void _us;
  const { data: copy, error } = await db.from("products").insert({
    ...rest,
    name: copyName,
    slug: await uniqueSlug(`${src.slug}-copy`),
    sku: await uniqueSku(`${src.sku}-C`),
    status: "draft",
    is_featured: false,
    created_by: session.userId,
  }).select("id, sku").single();
  if (error || !copy) return fail(friendlyDbError(error?.message));

  const { data: variants } = await db.from("product_variants").select("*").eq("product_id", productId).order("sort_order");
  if (variants?.length) {
    const skus = variantSkus(copy.sku, variants.map((v) => ({ size: v.size, color: v.color })));
    const { error: vErr } = await db.from("product_variants").insert(variants.map((v, i) => ({
      product_id: copy.id, sku: skus[i], size: v.size, color: v.color, color_hex: v.color_hex,
      price_override_cents: v.price_override_cents, is_active: v.is_active, sort_order: v.sort_order,
    })));
    if (vErr) return fail(`Copy created, but variants failed: ${friendlyDbError(vErr.message)}`);
  }
  const { data: prices } = await db.from("product_prices").select("*").eq("product_id", productId);
  if (prices?.length) await db.from("product_prices").insert(prices.map((p) => ({ ...p, product_id: copy.id })));
  const { data: cols } = await db.from("product_collections").select("*").eq("product_id", productId);
  if (cols?.length) await db.from("product_collections").insert(cols.map((c) => ({ ...c, product_id: copy.id })));

  const { data: images } = await db.from("product_images").select("*").eq("product_id", productId).order("sort_order");
  const svc = createServiceClient();
  for (const img of images ?? []) {
    try {
      const files = await copyProductImageFiles(img, copy.id);
      await svc.from("product_images").insert({
        product_id: copy.id, storage_path: files.storagePath, renditions: files.renditions, alt: img.alt, color: img.color,
        width: img.width, height: img.height, blur_data_url: img.blur_data_url, sort_order: img.sort_order,
      });
    } catch (e) {
      await logError("admin.product.duplicate.image", e, { productId, imageId: img.id });
    }
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "product.duplicate", entity: "products", entityId: copy.id, before: { from: productId } });
  refresh(copy.id);
  return ok("Copy created as a draft.", { id: copy.id });
}

async function productHasOrders(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data } = await createServiceClient().from("order_items").select("product_id").in("product_id", ids);
  return new Set((data ?? []).map((r) => r.product_id as string));
}

async function productHasStockHistory(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const svc = createServiceClient();
  const { data: variants } = await svc.from("product_variants").select("id, product_id").in("product_id", ids);
  const vIds = (variants ?? []).map((v) => v.id);
  if (!vIds.length) return new Set();
  const { data } = await svc.from("inventory_movements").select("variant_id").in("variant_id", vIds).limit(5000);
  const used = new Set((data ?? []).map((m) => m.variant_id));
  return new Set((variants ?? []).filter((v) => used.has(v.id)).map((v) => v.product_id as string));
}

async function hardDelete(session: AdminSession, productId: string): Promise<ActionResult> {
  const db = await createClient();
  const { data: images } = await db.from("product_images").select("storage_path, renditions").eq("product_id", productId);
  const { error } = await db.from("products").delete().eq("id", productId);
  if (error) return fail(friendlyDbError(error.message));
  for (const img of images ?? []) await deleteProductImageFiles(img).catch(() => undefined);
  await audit({ actorId: session.userId, actorLabel: session.email, action: "product.delete", entity: "products", entityId: productId });
  return ok("Deleted.");
}

export async function deleteProduct(productId: string): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  if (!uuid.safeParse(productId).success) return fail("Invalid product.");
  if ((await productHasOrders([productId])).size) {
    return fail("This dress appears in customer orders, so it cannot be deleted. Archive it instead — it will disappear from the shop but order history stays intact.");
  }
  if ((await productHasStockHistory([productId])).size) {
    return fail("This dress has stock history, so it cannot be deleted. Archive it instead.");
  }
  const r = await hardDelete(session, productId);
  refresh();
  return r;
}

/* ------------------------------------------------------------------ */
/* Bulk actions                                                        */
/* ------------------------------------------------------------------ */

const bulkSchema = z.object({
  ids: z.array(uuid).min(1, "Select at least one dress.").max(500),
  op: z.enum([
    "publish", "unpublish", "archive", "draft", "delete_drafts", "set_category", "price_percent",
    "new_on", "new_off", "best_on", "best_off", "featured_on", "featured_off",
  ]),
  value: z.string().optional(),
});

export async function bulkProducts(_prev: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  let ids: unknown;
  try { ids = JSON.parse(str(form, "ids") || "[]"); } catch { ids = []; }
  const parsed = bulkSchema.safeParse({ ids, op: str(form, "op"), value: str(form, "value") });
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const { op, value } = parsed.data;
  const list = parsed.data.ids;
  const db = await createClient();
  let done = 0;
  const skipped: string[] = [];

  const flag = (col: string, v: boolean) => db.from("products").update({ [col]: v }).in("id", list);

  switch (op) {
    case "publish": {
      for (const id of list) {
        const r = await setStatus(session, id, "published");
        if (r.ok) done++; else skipped.push(r.error ?? id);
      }
      break;
    }
    case "unpublish":
    case "archive":
    case "draft": {
      const status = op === "unpublish" ? "unpublished" : op === "archive" ? "archived" : "draft";
      const { error } = await db.from("products").update({ status }).in("id", list);
      if (error) return fail(friendlyDbError(error.message));
      done = list.length;
      break;
    }
    case "delete_drafts": {
      const { data: drafts } = await db.from("products").select("id").in("id", list).eq("status", "draft");
      const draftIds = (drafts ?? []).map((d) => d.id as string);
      const withOrders = await productHasOrders(draftIds);
      const withHistory = await productHasStockHistory(draftIds);
      for (const id of draftIds) {
        if (withOrders.has(id) || withHistory.has(id)) { skipped.push("a draft with order or stock history"); continue; }
        const r = await hardDelete(session, id);
        if (r.ok) done++; else skipped.push(r.error ?? id);
      }
      if (draftIds.length < list.length) skipped.push(`${list.length - draftIds.length} non-draft item(s) — only drafts can be deleted`);
      break;
    }
    case "set_category": {
      const cat = value && uuid.safeParse(value).success ? value : null;
      const { error } = await db.from("products").update({ category_id: cat }).in("id", list);
      if (error) return fail(friendlyDbError(error.message));
      done = list.length;
      break;
    }
    case "price_percent": {
      const pct = Number(String(value ?? "").replace(",", "."));
      if (!Number.isFinite(pct) || pct <= -90 || pct > 500 || pct === 0) return fail("Enter a percentage between -90 and 500 (e.g. 10 or -15).");
      const { data: rows } = await db.from("products").select("id, price_cents, sale_price_cents").in("id", list);
      for (const r of rows ?? []) {
        const factor = 1 + pct / 100;
        const price = Math.round((r.price_cents * factor) / 100) * 100; // round to whole euros
        const sale = r.sale_price_cents == null ? null : Math.round((r.sale_price_cents * factor) / 100) * 100;
        const { error } = await db.from("products").update({ price_cents: price, sale_price_cents: sale != null && sale < price ? sale : null }).eq("id", r.id);
        if (error) skipped.push(friendlyDbError(error.message)); else done++;
      }
      break;
    }
    default: {
      const [col, on] = {
        new_on: ["is_new_arrival", true], new_off: ["is_new_arrival", false],
        best_on: ["is_bestseller", true], best_off: ["is_bestseller", false],
        featured_on: ["is_featured", true], featured_off: ["is_featured", false],
      }[op] as [string, boolean];
      const { error } = await flag(col, on);
      if (error) return fail(friendlyDbError(error.message));
      done = list.length;
    }
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: `product.bulk.${op}`, entity: "products", after: { ids: list, value } });
  refresh();
  const msg = `${done} dress${done === 1 ? "" : "es"} updated.`;
  return skipped.length ? { ok: done > 0, message: msg, error: `${msg} Skipped: ${[...new Set(skipped)].join("; ")}` } : ok(msg);
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

export async function uploadProductImage(form: FormData): Promise<ActionResult<{ id: string }>> {
  await requireAdmin(AREA);
  const productId = str(form, "product_id");
  if (!uuid.safeParse(productId).success) return fail("Invalid product.");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("No file received.");
  const db = await createClient();
  const { data: last } = await db.from("product_images").select("sort_order").eq("product_id", productId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  try {
    const id = await addProductImage(productId, file, { color: optStr(form, "color"), sortOrder: (last?.sort_order ?? -1) + 1 });
    refresh(productId);
    return ok("Photo uploaded.", { id });
  } catch (e) {
    if (e instanceof ImageError) return fail(`${file.name}: ${e.message}`);
    await logError("admin.product.image_upload", e, { productId });
    return fail(`${file.name}: upload failed. Please try again.`);
  }
}

export async function reorderImages(productId: string, orderedIds: string[]): Promise<ActionResult> {
  await requireAdmin(AREA);
  if (!uuid.safeParse(productId).success || !orderedIds.every((i) => uuid.safeParse(i).success)) return fail("Invalid request.");
  const db = await createClient();
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await db.from("product_images").update({ sort_order: i }).eq("id", orderedIds[i]).eq("product_id", productId);
    if (error) return fail(friendlyDbError(error.message));
  }
  refresh(productId);
  return ok("Photo order saved.");
}

export async function updateImage(_prev: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const id = str(form, "id");
  const productId = str(form, "product_id");
  if (!uuid.safeParse(id).success) return fail("Invalid photo.");
  const db = await createClient();
  const { error } = await db.from("product_images").update({ alt: i18n(form, "alt"), color: optStr(form, "color") }).eq("id", id);
  if (error) return fail(friendlyDbError(error.message));
  refresh(productId);
  return ok("Saved.");
}

export async function deleteImage(imageId: string): Promise<ActionResult> {
  await requireAdmin(AREA);
  if (!uuid.safeParse(imageId).success) return fail("Invalid photo.");
  const db = await createClient();
  const { data: img } = await db.from("product_images").select("*").eq("id", imageId).single();
  if (!img) return fail("Photo not found.");
  const { error } = await db.from("product_images").delete().eq("id", imageId);
  if (error) return fail(friendlyDbError(error.message));
  await deleteProductImageFiles(img).catch((e) => logError("admin.product.image_delete", e, { imageId }));
  refresh(img.product_id);
  return ok("Photo deleted.");
}

/* ------------------------------------------------------------------ */
/* Variants                                                            */
/* ------------------------------------------------------------------ */

export async function addVariants(_prev: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const productId = str(form, "product_id");
  if (!uuid.safeParse(productId).success) return fail("Invalid product.");
  const sizes = str(form, "sizes").split(",").map((s) => s.trim()).filter(Boolean);
  const colorName = str(form, "color");
  const hex = optStr(form, "color_hex");
  if (!sizes.length || !colorName) return fail("Enter at least one size and a colour.");
  if (hex && !/^#[0-9a-fA-F]{6}$/.test(hex)) return fail("Colour swatch must look like #C9A96E.");
  const db = await createClient();
  const { data: product } = await db.from("products").select("sku, fulfilment_type").eq("id", productId).single();
  const { data: existing } = await db.from("product_variants").select("sku, size, color, sort_order").eq("product_id", productId);
  if (!product) return fail("Product not found.");
  const fresh = sizes.filter((s) => !(existing ?? []).some((v) => v.size.toLowerCase() === s.toLowerCase() && v.color.toLowerCase() === colorName.toLowerCase()));
  if (!fresh.length) return fail("Those sizes already exist in this colour.");
  const skus = variantSkus(product.sku, fresh.map((size) => ({ size, color: colorName })), new Set((existing ?? []).map((v) => v.sku)));
  const maxSort = Math.max(0, ...(existing ?? []).map((v) => v.sort_order));
  const { data: created, error } = await db.from("product_variants").insert(fresh.map((size, i) => ({
    product_id: productId, sku: skus[i], size, color: colorName, color_hex: hex, sort_order: maxSort + i + 1,
  }))).select("id");
  if (error) return fail(friendlyDbError(error.message));
  const qty = int(form, "stock");
  if (product.fulfilment_type === "ready_to_ship" && qty && qty > 0) {
    const svc = createServiceClient();
    for (const v of created ?? []) {
      await svc.rpc("rb_set_inventory_count", { p_variant: v.id, p_location: null, p_count: qty, p_note: "Opening stock", p_actor: session.userId, p_actor_label: session.email });
    }
  }
  refresh(productId);
  return ok(`${fresh.length} size${fresh.length === 1 ? "" : "s"} added.`);
}

export async function updateVariant(_prev: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const id = str(form, "id");
  const productId = str(form, "product_id");
  if (!uuid.safeParse(id).success) return fail("Invalid variant.");
  const sku = str(form, "sku").toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,79}$/.test(sku)) return fail("Invalid SKU.");
  const hex = optStr(form, "color_hex");
  if (hex && !/^#[0-9a-fA-F]{6}$/.test(hex)) return fail("Colour swatch must look like #C9A96E.");
  const override = parseEuros(form.get("price_override"));
  if (override != null && Number.isNaN(override)) return fail("Invalid price.");
  const db = await createClient();
  const { error } = await db.from("product_variants").update({
    sku, size: str(form, "size"), color: str(form, "color"), color_hex: hex, price_override_cents: override,
    is_active: bool(form, "is_active"),
  }).eq("id", id);
  if (error) return fail(friendlyDbError(error.message));
  refresh(productId);
  return ok("Saved.");
}

export async function deleteVariant(variantId: string): Promise<ActionResult> {
  await requireAdmin(AREA);
  if (!uuid.safeParse(variantId).success) return fail("Invalid variant.");
  const svc = createServiceClient();
  const [{ count: orders }, { count: moves }] = await Promise.all([
    svc.from("order_items").select("id", { count: "exact", head: true }).eq("variant_id", variantId),
    svc.from("inventory_movements").select("id", { count: "exact", head: true }).eq("variant_id", variantId),
  ]);
  if ((orders ?? 0) > 0 || (moves ?? 0) > 0) return fail("This size has orders or stock history. Untick “Active” to hide it instead.");
  const db = await createClient();
  const { data: v } = await db.from("product_variants").select("product_id").eq("id", variantId).single();
  const { error } = await db.from("product_variants").delete().eq("id", variantId);
  if (error) return fail(friendlyDbError(error.message));
  refresh(v?.product_id);
  return ok("Removed.");
}
