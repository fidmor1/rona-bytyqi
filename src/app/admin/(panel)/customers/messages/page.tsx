import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionButton } from "@/lib/admin/b-form";
import { fmtDateTime } from "@/lib/admin/b-format";
import { setMessageStatus } from "../actions";
import { CustomerTabs } from "../tabs";

export const metadata = { title: "Contact messages" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("customers");
  const sp = await searchParams;
  const status = ["new", "answered", "archived"].includes(sp.status ?? "") ? sp.status! : "new";
  const db = await createClient();
  const { data: msgs } = await db.from("contact_messages").select("*").eq("status", status).order("created_at", { ascending: false }).limit(200);
  return (
    <div>
      <PageHeader title="Customers" description="Messages sent through the website contact form. Reply from your e-mail, then mark them answered." />
      <CustomerTabs active="messages" />
      <div className="mb-4 flex gap-2">
        {["new", "answered", "archived"].map((s) => (
          <a key={s} href={`?status=${s}`} className={s === status ? ui.btnPrimary : ui.btnSecondary}>{s}</a>
        ))}
      </div>
      {(msgs ?? []).length === 0 ? <EmptyState title={`No ${status} messages`} /> : (
        <ul className="space-y-4">
          {(msgs ?? []).map((m) => (
            <li key={m.id} className="rounded-sm border border-line bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{m.subject || "(no subject)"}</div>
                  <div className="text-sm text-stone">{m.name} · <a className="underline" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject ?? "Your message"}`)}`}>{m.email}</a>{m.phone ? ` · ${m.phone}` : ""}{m.order_number ? ` · order ${m.order_number}` : ""}</div>
                </div>
                <div className="flex items-center gap-2 text-xs text-stone">{fmtDateTime(m.created_at)} <StatusBadge status={m.status === "new" ? "warn" : "neutral"} tone={m.status === "new" ? "warn" : "neutral"} label={m.status} /></div>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-charcoal">{m.message}</p>
              <div className="mt-4 flex gap-2">
                {m.status !== "answered" && <ActionButton action={setMessageStatus} fields={{ messageId: m.id, status: "answered" }} label="Mark answered" />}
                {m.status !== "archived" && <ActionButton action={setMessageStatus} fields={{ messageId: m.id, status: "archived" }} label="Archive" />}
                {m.status !== "new" && <ActionButton action={setMessageStatus} fields={{ messageId: m.id, status: "new" }} label="Move to new" />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
