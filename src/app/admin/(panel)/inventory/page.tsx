import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { tr } from "@/lib/i18n/config";
import { EmptyState, PageHeader, Stat, ui } from "@/components/admin/ui";
import { StockTable, type StockRow } from "@/components/admin/inventory/stock-table";

export const metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  await requireAdmin("inventory");
  const sp = await searchParams;
  const db = await createClient();
  const [{ data: variants }, { data: setting }] = await Promise.all([
    db.from("product_variants")
      .select("id, sku, size, color, color_hex, is_active, products!inner(id, name, status, fulfilment_type), inventory_levels(on_hand, reserved, sold, returned, damaged, bin_location, low_stock_threshold)")
      .eq("products.fulfilment_type", "ready_to_ship")
      .neq("products.status", "archived")
      .order("sku")
      .limit(5000),
    db.from("store_settings").select("value").eq("key", "inventory").maybeSingle(),
  ]);
  const defaultThreshold = Number(setting?.value?.low_stock_threshold ?? 1);

  let rows: StockRow[] = (variants ?? []).map((v) => {
    const p = (Array.isArray(v.products) ? v.products[0] : v.products) as { id: string; name: Record<string, string>; status: string };
    const sum = (k: "on_hand" | "reserved" | "sold" | "returned" | "damaged") =>
      (v.inventory_levels ?? []).reduce((s: number, l: Record<string, number>) => s + (l[k] ?? 0), 0);
    const lvl = (v.inventory_levels ?? [])[0] as { bin_location?: string | null; low_stock_threshold?: number | null } | undefined;
    const onHand = sum("on_hand");
    const reserved = sum("reserved");
    const threshold = lvl?.low_stock_threshold ?? defaultThreshold;
    return {
      variantId: v.id, productId: p.id, productName: tr(p.name, "en"), productStatus: p.status, sku: v.sku, size: v.size, color: v.color,
      colorHex: v.color_hex, active: v.is_active, onHand, reserved, available: onHand - reserved, sold: sum("sold"),
      returned: sum("returned"), damaged: sum("damaged"), bin: lvl?.bin_location ?? null, low: v.is_active && onHand - reserved <= threshold,
    };
  });
  const totals = {
    pieces: rows.reduce((s, r) => s + r.onHand, 0),
    reserved: rows.reduce((s, r) => s + r.reserved, 0),
    low: rows.filter((r) => r.low && r.productStatus === "published").length,
    out: rows.filter((r) => r.available <= 0 && r.active && r.productStatus === "published").length,
  };
  const q = sp.q?.trim().toLowerCase();
  if (q) rows = rows.filter((r) => r.sku.toLowerCase().includes(q) || r.productName.toLowerCase().includes(q) || (r.bin ?? "").toLowerCase().includes(q));
  if (sp.filter === "low") rows = rows.filter((r) => r.low);
  if (sp.filter === "out") rows = rows.filter((r) => r.available <= 0 && r.active);
  if (sp.filter === "reserved") rows = rows.filter((r) => r.reserved > 0);

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Ready-to-ship stock in the studio. Made-to-order dresses are controlled by production capacity instead."
        actions={<>
          <Link href="/admin/inventory/bulk" className={ui.btnSecondary}>Bulk update</Link>
          <Link href="/admin/inventory/movements" className={ui.btnSecondary}>Stock history</Link>
        </>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pieces in studio" value={totals.pieces} />
        <Stat label="Reserved (unpaid orders)" value={totals.reserved} href="?filter=reserved" />
        <Stat label="Low stock" value={totals.low} href="?filter=low" tone={totals.low ? "warn" : undefined} />
        <Stat label="Sold out" value={totals.out} href="?filter=out" tone={totals.out ? "warn" : undefined} />
      </div>
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search dress, SKU or location…" className={`${ui.input} max-w-sm`} />
        <select name="filter" defaultValue={sp.filter ?? ""} className={`${ui.select} w-auto`}>
          <option value="">All items</option>
          <option value="low">Low stock</option>
          <option value="out">Sold out</option>
          <option value="reserved">Reserved</option>
        </select>
        <button className={ui.btnSecondary}>Filter</button>
      </form>
      {rows.length === 0
        ? <EmptyState title="Nothing here">Ready-to-ship dresses appear here with their stock per size and colour.</EmptyState>
        : <StockTable rows={rows} />}
    </>
  );
}
