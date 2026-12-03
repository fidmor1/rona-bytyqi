import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, ui } from "@/components/admin/ui";
import { DeletePageButton, PageEditor } from "@/components/admin/content/page-editor";

export const metadata = { title: "Edit page" };

export default async function EditPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdmin("content");
  const { slug } = await params;
  const db = await createClient();
  const { data: p } = await db.from("pages").select("*").eq("slug", slug).maybeSingle();
  if (!p) notFound();
  return (
    <>
      <PageHeader title={(p.title as Record<string, string>)?.en ?? slug} back={{ href: "/admin/content/pages", label: "Pages" }}
        description={<>Address: <span className="font-mono">/en/{slug}</span> and <span className="font-mono">/sq/{slug}</span></>}
        actions={<>
          {p.is_published && <a href={`/en/${slug}`} target="_blank" rel="noreferrer" className={ui.btnSecondary}>View on site</a>}
          <DeletePageButton slug={slug} disabled={p.is_published} />
        </>} />
      <Card>
        <PageEditor page={{ slug, title: p.title ?? {}, body: p.body ?? {}, seo_description: p.seo_description ?? {}, is_published: p.is_published, needs_legal_review: p.needs_legal_review }} />
      </Card>
    </>
  );
}
