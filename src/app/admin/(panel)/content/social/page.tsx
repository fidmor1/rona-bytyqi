import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader } from "@/components/admin/ui";
import { SocialForm } from "@/components/admin/content/social-form";

export const metadata = { title: "Instagram" };

export default async function SocialPage() {
  await requireAdmin("content");
  const db = await createClient();
  const { data } = await db.from("store_settings").select("value").eq("key", "social").maybeSingle();
  const v = (data?.value ?? {}) as { instagram_handle?: string; instagram_embed_posts?: string[] };
  return (
    <>
      <PageHeader title="Instagram" back={{ href: "/admin/content", label: "Website content" }}
        description="The homepage shows the posts you choose here." />
      <Card><SocialForm handle={v.instagram_handle ?? ""} posts={v.instagram_embed_posts ?? []} /></Card>
    </>
  );
}
