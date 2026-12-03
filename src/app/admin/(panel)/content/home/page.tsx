import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { publicUrl, thumbUrl } from "@/lib/admin/catalog";
import { Card, PageHeader } from "@/components/admin/ui";
import { FeaturedPicker, HeroForm, SectionsForm, type PickProduct } from "@/components/admin/content/home-forms";

export const metadata = { title: "Homepage" };

export default async function HomeContentPage() {
  await requireAdmin("content");
  const db = await createClient();
  const [{ data: blocks }, { data: cats }, { data: prods }] = await Promise.all([
    db.from("content_blocks").select("key, value").in("key", ["home.hero", "home.sections", "home.featured_product_ids"]),
    db.from("categories").select("slug, name").eq("is_active", true).order("sort_order"),
    db.from("products").select("id, name, status, categories(name), product_images(storage_path, renditions, sort_order)").neq("status", "archived").order("created_at", { ascending: false }).limit(500),
  ]);
  const get = (k: string) => blocks?.find((b) => b.key === k)?.value;
  const hero = (get("home.hero") ?? {}) as Record<string, unknown>;
  const products: PickProduct[] = (prods ?? []).map((p) => {
    const imgs = ((p.product_images ?? []) as { storage_path: string; renditions: Record<string, string> | null; sort_order: number }[]).sort((a, b) => a.sort_order - b.sort_order);
    const cat = (Array.isArray(p.categories) ? p.categories[0] : p.categories) as { name: Record<string, string> } | null;
    return { id: p.id, name: (p.name as Record<string, string>)?.en ?? "", status: p.status, thumb: imgs[0] ? thumbUrl(imgs[0]) : null, category: cat?.name?.en ?? "" };
  });
  return (
    <>
      <PageHeader title="Homepage" back={{ href: "/admin/content", label: "Website content" }} description="The first thing customers see. Save each block separately." />
      <div className="space-y-6">
        <Card title="Hero (top of the homepage)">
          <HeroForm hero={hero as never} imageUrl={publicUrl("site-content", hero.image_path as string | null)} mobileUrl={publicUrl("site-content", hero.mobile_image_path as string | null)} videoUrl={publicUrl("site-media", hero.video_path as string | null)} />
        </Card>
        <Card title="Sections — what shows and in which order">
          <SectionsForm sections={(get("home.sections") ?? {}) as Record<string, unknown>} categories={(cats ?? []).map((c) => ({ slug: c.slug, name: (c.name as Record<string, string>)?.en ?? c.slug }))} />
        </Card>
        <Card title="Featured dresses">
          <FeaturedPicker products={products} selected={Array.isArray(get("home.featured_product_ids")) ? (get("home.featured_product_ids") as string[]) : []} />
        </Card>
      </div>
    </>
  );
}
