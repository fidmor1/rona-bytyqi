import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { svc } from "@/lib/admin/a-db";
import { serverEnv } from "@/lib/env";
import { DataTable, Notice, PageHeader, StatusBadge, ui } from "@/components/admin/ui";

export const metadata = { title: "E-mail templates" };

export default async function EmailsPage() {
  await requireAdmin("content");
  // email_templates is readable by order managers only under RLS; read via the service role after the guard.
  const { data } = await svc().from("email_templates").select("key, name, subject, is_enabled, updated_at").order("name");
  return (
    <>
      <PageHeader title="E-mail templates" back={{ href: "/admin/content", label: "Website content" }}
        description="Automatic e-mails sent to customers and to the studio. Values in {{double braces}} are filled in for each order." />
      {!(serverEnv.emailProvider === "resend" && serverEnv.resendApiKey && serverEnv.emailFrom) && (
        <div className="mb-6"><Notice tone="warn">No e-mail provider is configured (EMAIL_PROVIDER=resend, RESEND_API_KEY and EMAIL_FROM), so e-mails are queued but not delivered to customers.</Notice></div>
      )}
      <DataTable>
        <thead><tr><th className={ui.th}>E-mail</th><th className={ui.th}>Subject (English)</th><th className={ui.th}>Status</th><th className={ui.th} /></tr></thead>
        <tbody>
          {(data ?? []).map((t) => (
            <tr key={t.key}>
              <td className={`${ui.td} font-medium`}>{t.name}</td>
              <td className={`${ui.td} text-sm text-stone`}>{(t.subject as Record<string, string>)?.en}</td>
              <td className={ui.td}><StatusBadge status={t.is_enabled ? "active" : "inactive"} label={t.is_enabled ? "On" : "Off"} /></td>
              <td className={`${ui.td} text-right`}><Link href={`/admin/content/emails/${t.key}`} className={ui.btnSecondary}>Edit</Link></td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </>
  );
}
