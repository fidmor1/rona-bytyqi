import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { publicUrl } from "@/lib/admin/catalog";
import { tr } from "@/lib/i18n/config";
import { Card, PageHeader } from "@/components/admin/ui";
import { TaxonomyEditor } from "@/components/admin/categories/taxonomy-editor";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  await requireAdmin("categories");
  const db = await createClient();
  const [{ data: categories }, { data: collections }, { data: counts }, { data: colCounts }] = await Promise.all([
    db.from("categories").select("*").order("sort_order"),
    db.from("collections").select("*").order("sort_order"),
    db.from("products").select("category_id").neq("status", "archived"),
    db.from("product_collections").select("collection_id"),
  ]);
  const catCount = new Map<string, number>();
  for (const p of counts ?? []) if (p.category_id) catCount.set(p.category_id, (catCount.get(p.category_id) ?? 0) + 1);
  const colCount = new Map<string, number>();
  for (const c of colCounts ?? []) colCount.set(c.collection_id, (colCount.get(c.collection_id) ?? 0) + 1);

  return (
    <>
      <PageHeader title="Categories & collections" description="Categories organise the shop menu (e.g. Evening Dresses). Collections group dresses across categories for campaigns (e.g. Bridal 2027)." />
      <div className="space-y-8">
        <Card title="Categories">
          <TaxonomyEditor kind="categories"
            items={(categories ?? []).map((c) => ({ ...c, imageUrl: publicUrl("site-content", c.image_path), count: catCount.get(c.id) ?? 0 }))}
            parents={(categories ?? []).map((c) => ({ id: c.id, name: tr(c.name, "en") }))} />
        </Card>
        <Card title="Collections">
          <TaxonomyEditor kind="collections"
            items={(collections ?? []).map((c) => ({ ...c, imageUrl: publicUrl("site-content", c.image_path), count: colCount.get(c.id) ?? 0 }))} />
        </Card>
      </div>
    </>
  );
}
