import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { thumbUrl } from "@/lib/admin/catalog";
import { tr } from "@/lib/i18n/config";
import { EmptyState, PageHeader, ui } from "@/components/admin/ui";
import { ProductTable, type ProductRow } from "@/components/admin/products/product-table";

export const metadata = { title: "Products" };
const PAGE = 50;

export default async function ProductsPage({ searchParams }: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; type?: string; page?: string }>;
}) {
  await requireAdmin("products");
  const sp = await searchParams;
  const db = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);

  let query = db.from("products")
    .select(`id, slug, sku, name, status, fulfilment_type, price_cents, sale_price_cents, is_new_arrival, is_bestseller, is_featured,
      category_id, updated_at, product_images(storage_path, renditions, sort_order),
      product_variants(id, is_active, inventory_levels(on_hand, reserved))`, { count: "exact" })
    .order("updated_at", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  const q = sp.q?.trim().replace(/[%,()*]/g, " ").trim();
  if (q) query = query.or(`sku.ilike.%${q}%,name->>en.ilike.%${q}%,name->>sq.ilike.%${q}%`);
  if (sp.status && ["draft", "published", "unpublished", "archived"].includes(sp.status)) query = query.eq("status", sp.status);
  else query = query.neq("status", "archived");
  if (sp.category) query = query.eq("category_id", sp.category);
  if (sp.type === "ready_to_ship" || sp.type === "made_to_order") query = query.eq("fulfilment_type", sp.type);

  const [{ data, count, error }, { data: categories }] = await Promise.all([
    query,
    db.from("categories").select("id, name").order("sort_order"),
  ]);
  const catName = new Map((categories ?? []).map((c) => [c.id, tr(c.name, "en")]));

  const rows: ProductRow[] = (data ?? []).map((p) => {
    const imgs = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
    const variants = p.product_variants ?? [];
    const available = variants.filter((v) => v.is_active).reduce((s, v) =>
      s + (v.inventory_levels ?? []).reduce((t: number, l: { on_hand: number; reserved: number }) => t + l.on_hand - l.reserved, 0), 0);
    return {
      id: p.id, sku: p.sku, slug: p.slug, name: tr(p.name, "en"), status: p.status, fulfilment: p.fulfilment_type,
      price: p.price_cents, sale: p.sale_price_cents, category: p.category_id ? catName.get(p.category_id) ?? "" : "",
      thumb: thumbUrl(imgs[0], 160), variants: variants.filter((v) => v.is_active).length, available,
      flags: { new: p.is_new_arrival, best: p.is_bestseller, featured: p.is_featured }, updated: p.updated_at,
    };
  });
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const qs = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `?${u.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Products"
        description="Every dress in your shop. Changes appear on the website immediately."
        actions={<Link href="/admin/products/new" className={ui.btnGold}>+ Add new dress</Link>}
      />
      <form className="mb-5 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <input name="q" defaultValue={sp.q} placeholder="Search name or SKU…" className={ui.input} />
        <select name="status" defaultValue={sp.status ?? ""} className={ui.select}>
          <option value="">All (not archived)</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="unpublished">Unpublished</option>
          <option value="archived">Archived</option>
        </select>
        <select name="category" defaultValue={sp.category ?? ""} className={ui.select}>
          <option value="">All categories</option>
          {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{tr(c.name, "en")}</option>)}
        </select>
        <select name="type" defaultValue={sp.type ?? ""} className={ui.select}>
          <option value="">Ready-to-ship & made-to-order</option>
          <option value="ready_to_ship">Ready to ship</option>
          <option value="made_to_order">Made to order</option>
        </select>
        <button className={ui.btnSecondary}>Filter</button>
      </form>
      {error && <p className="mb-4 text-sm text-danger">{error.message}</p>}
      {rows.length === 0 ? (
        <EmptyState title={q || sp.status || sp.category ? "No dresses match" : "No dresses yet"}
          action={<Link href="/admin/products/new" className={ui.btnGold}>+ Add your first dress</Link>}>
          Add a dress with its photos, sizes and colours in about two minutes.
        </EmptyState>
      ) : (
        <ProductTable rows={rows} categories={(categories ?? []).map((c) => ({ id: c.id, name: tr(c.name, "en") }))} />
      )}
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          <span className="text-stone">{count} dresses · page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={ui.btnSecondary} href={qs({ page: String(page - 1) })}>Previous</Link>}
            {page < pages && <Link className={ui.btnSecondary} href={qs({ page: String(page + 1) })}>Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
