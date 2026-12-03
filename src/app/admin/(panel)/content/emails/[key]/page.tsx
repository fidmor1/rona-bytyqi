import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { svc } from "@/lib/admin/a-db";
import { publicEnv } from "@/lib/env";
import { Card, PageHeader } from "@/components/admin/ui";
import { EmailEditor } from "@/components/admin/content/email-editor";

export const metadata = { title: "Edit e-mail" };

export default async function EmailTemplatePage({ params }: { params: Promise<{ key: string }> }) {
  await requireAdmin("content");
  const { key } = await params;
  const { data: t } = await svc().from("email_templates").select("*").eq("key", key).maybeSingle();
  if (!t) notFound();
  return (
    <>
      <PageHeader title={t.name} back={{ href: "/admin/content/emails", label: "E-mail templates" }}
        description="Write in plain text. **bold**, _italic_, # headings and - lists are supported. The preview uses example values only." />
      <Card>
        <EmailEditor tplKey={t.key} subject={t.subject ?? {}} body={t.body ?? {}} enabled={t.is_enabled} variables={t.variables ?? []} siteUrl={publicEnv.siteUrl} />
      </Card>
    </>
  );
}
