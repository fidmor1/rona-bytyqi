"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { fail, int, ok, str, type ActionResult } from "@/lib/admin/catalog";
import { svc } from "@/lib/admin/a-db";
import { parseDbError } from "@/lib/server/db-errors";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();

function dbMessage(e: { message?: string }): string {
  const be = parseDbError(e);
  if (be?.code === "INVENTORY_CONSTRAINT") return "Stock cannot go below zero or below the quantity reserved for unpaid orders.";
  if (be) return be.detail || be.code;
  return e.message ?? "Something went wrong.";
}

export async function adjustStock(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin("inventory");
  const variantId = str(form, "variant_id");
  const mode = str(form, "mode");
  const qty = int(form, "quantity");
  const note = str(form, "note").slice(0, 500);
  const bin = form.has("bin_location") ? str(form, "bin_location").slice(0, 60) : null;
  if (!uuid.safeParse(variantId).success) return fail("Invalid item.");
  if (!["receive", "adjust", "count", "damaged", "bin"].includes(mode)) return fail("Choose what you want to do.");
  const db = svc();
  const actor = { p_actor: session.userId, p_actor_label: session.email };

  if (mode === "bin") {
    const { data: loc } = await db.rpc("rb_default_location");
    await db.from("inventory_levels").upsert({ variant_id: variantId, location_id: loc, bin_location: bin || null }, { onConflict: "variant_id,location_id" });
    revalidatePath("/admin/inventory");
    return ok("Location saved.");
  }
  if (qty == null || Number.isNaN(qty)) return fail("Enter a whole number.");

  let error: { message?: string } | null = null;
  if (mode === "count") {
    if (qty < 0) return fail("A count cannot be negative.");
    ({ error } = await db.rpc("rb_set_inventory_count", { p_variant: variantId, p_location: null, p_count: qty, p_note: note || "Stock count", ...actor }));
  } else {
    if (mode !== "receive" && !note) return fail("Please add a short note explaining the change.");
    if (qty === 0) return fail("Enter a quantity other than 0.");
    if ((mode === "receive" || mode === "damaged") && qty < 0) return fail("Enter a positive quantity.");
    const change = mode === "damaged" ? -Math.abs(qty) : qty;
    const reason = { receive: "stock_received", adjust: "manual_adjustment", damaged: "damaged" }[mode as "receive" | "adjust" | "damaged"];
    ({ error } = await db.rpc("rb_adjust_inventory", {
      p_variant: variantId, p_location: null, p_change: change, p_reason: reason, p_note: note || null, ...actor, p_bin_location: bin,
    }));
  }
  if (error) return fail(dbMessage(error));
  revalidatePath("/admin/inventory");
  revalidatePath("/", "layout");
  return ok("Stock updated.");
}

export interface BulkRow { sku: string; count: number; variantId?: string; name?: string; current?: number; reserved?: number; problem?: string }

function parseRows(text: string): { rows: BulkRow[]; bad: string[] } {
  const rows: BulkRow[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^sku\b/i.test(line)) continue;
    const [sku, count] = line.split(/[,;\t]/).map((s) => s.trim());
    const n = Number(count);
    if (!sku || !Number.isInteger(n) || n < 0) { bad.push(line); continue; }
    rows.push({ sku: sku.toUpperCase(), count: n });
  }
  return { rows, bad };
}

export async function bulkStock(_p: unknown, form: FormData): Promise<ActionResult<{ rows: BulkRow[]; bad: string[]; applied?: number }>> {
  const session = await requireAdmin("inventory");
  const { rows, bad } = parseRows(str(form, "data"));
  if (!rows.length) return fail("Paste at least one line in the form SKU,count.");
  if (rows.length > 2000) return fail("Up to 2000 lines at a time.");
  const db = await createClient();
  const { data: variants } = await db.from("product_variants")
    .select("id, sku, size, color, products(name, fulfilment_type), inventory_levels(on_hand, reserved)")
    .in("sku", rows.map((r) => r.sku));
  const bySku = new Map((variants ?? []).map((v) => [v.sku.toUpperCase(), v]));
  for (const r of rows) {
    const v = bySku.get(r.sku);
    if (!v) { r.problem = "SKU not found"; continue; }
    const p = Array.isArray(v.products) ? v.products[0] : v.products;
    r.variantId = v.id;
    r.name = `${p?.name?.en ?? ""} — ${v.size} / ${v.color}`;
    r.current = (v.inventory_levels ?? []).reduce((s: number, l: { on_hand: number }) => s + l.on_hand, 0);
    r.reserved = (v.inventory_levels ?? []).reduce((s: number, l: { reserved: number }) => s + l.reserved, 0);
    if (p?.fulfilment_type === "made_to_order") r.problem = "Made-to-order (no stock)";
    else if (r.count < (r.reserved ?? 0)) r.problem = `Below reserved (${r.reserved})`;
  }
  if (str(form, "intent") !== "apply") return ok("Preview ready.", { rows, bad });

  const note = str(form, "note") || "Bulk stock update";
  let applied = 0;
  for (const r of rows) {
    if (r.problem || !r.variantId || r.current === r.count) continue;
    const { error } = await svc().rpc("rb_set_inventory_count", {
      p_variant: r.variantId, p_location: null, p_count: r.count, p_note: note, p_actor: session.userId, p_actor_label: session.email,
    });
    if (error) r.problem = dbMessage(error); else applied++;
  }
  revalidatePath("/admin/inventory");
  revalidatePath("/", "layout");
  return ok(`${applied} item${applied === 1 ? "" : "s"} updated.`, { rows, bad, applied });
}
