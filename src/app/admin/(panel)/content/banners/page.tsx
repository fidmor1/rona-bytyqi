import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { publicUrl } from "@/lib/admin/catalog";
import { BANNER_PLACEMENTS } from "@/lib/admin/a-content";
import { Card, EmptyState, PageHeader } from "@/components/admin/ui";
import { BannerForm, BannerItem, type BannerView } from "@/components/admin/content/banner-editor";

export const metadata = { title: "Banners" };

export default async function BannersPage() {
  await requireAdmin("content");
  const db = await createClient();
  const { data } = await db.from("banners").select("*").order("placement").order("sort_order");
  const now = Date.now();
  const banners: BannerView[] = (data ?? []).map((b) => ({
    id: b.id, placement: b.placement, title: b.title ?? {}, body: b.body ?? {}, cta_label: b.cta_label ?? {}, link_url: b.link_url,
    imageUrl: publicUrl("site-content", b.image_path), starts_at: b.starts_at, ends_at: b.ends_at, is_active: b.is_active, sort_order: b.sort_order,
    state: !b.is_active ? "off" : b.ends_at && Date.parse(b.ends_at) <= now ? "ended" : b.starts_at && Date.parse(b.starts_at) > now ? "scheduled" : "live",
  }));
  return (
    <>
      <PageHeader title="Banners & announcements" back={{ href: "/admin/content", label: "Website content" }}
        description="Promotions and messages. Set dates to start and stop a banner automatically. Times are in your computer’s time zone." />
      <div className="space-y-8">
        {banners.length === 0 ? <EmptyState title="No banners yet" /> : BANNER_PLACEMENTS.map((p) => {
          const list = banners.filter((b) => b.placement === p.value);
          if (!list.length) return null;
          return (
            <section key={p.value}>
              <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-charcoal">{p.label}</h2>
              <div className="space-y-2">{list.map((b) => <BannerItem key={b.id} banner={b} />)}</div>
            </section>
          );
        })}
        <Card title="New banner"><BannerForm /></Card>
      </div>
    </>
  );
}
