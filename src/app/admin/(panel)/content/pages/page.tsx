import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, DataTable, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { PageEditor } from "@/components/admin/content/page-editor";

export const metadata = { title: "Pages" };

export default async function PagesList() {
  await requireAdmin("content");
  const db = await createClient();
  const { data } = await db.from("pages").select("slug, title, is_published, needs_legal_review, updated_at").order("slug");
  return (
    <>
      <PageHeader title="Pages & policies" back={{ href: "/admin/content", label: "Website content" }}
        description="Shipping, returns, privacy, terms and other information pages. Legal pages start as drafts with placeholders: have them completed and checked by a legal professional before publishing." />
      <DataTable>
        <thead><tr><th className={ui.th}>Page</th><th className={ui.th}>Address</th><th className={ui.th}>Status</th><th className={ui.th}>Updated</th><th className={ui.th} /></tr></thead>
        <tbody>
          {(data ?? []).map((p) => (
            <tr key={p.slug}>
              <td className={`${ui.td} font-medium`}>{(p.title as Record<string, string>)?.en}</td>
              <td className={`${ui.td} font-mono text-xs text-stone`}>/{p.slug}</td>
              <td className={ui.td}>
                <div className="flex flex-wrap gap-1">
                  <StatusBadge status={p.is_published ? "published" : "draft"} />
                  {p.needs_legal_review && <StatusBadge status="review" label="Needs legal review" tone="warn" />}
                </div>
              </td>
              <td className={`${ui.td} text-xs text-stone`}>{new Date(p.updated_at).toLocaleDateString("en-GB")}</td>
              <td className={`${ui.td} text-right`}><Link href={`/admin/content/pages/${p.slug}`} className={ui.btnSecondary}>Edit</Link></td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <div className="mt-8">
        <Card title="New page">
          <PageEditor isNew page={{ slug: "", title: {}, body: {}, seo_description: {}, is_published: false, needs_legal_review: false }} />
        </Card>
      </div>
    </>
  );
}
