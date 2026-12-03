import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { DataTable, EmptyState, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { fmtDateTime } from "@/lib/admin/b-format";

export const metadata = { title: "Provider notifications" };

export default async function PaymentEventsPage() {
  await requireAdmin("settings");
  const db = await createClient();
  const { data: events } = await db.from("payment_events").select("*").order("received_at", { ascending: false }).limit(200);
  return (
    <div>
      <PageHeader back={{ href: "/admin/payments", label: "Payments" }} title="Provider notifications"
        description="Every server-to-server message received from payment providers. Duplicates are recorded once and never applied twice." />
      {(events ?? []).length === 0 ? <EmptyState title="No notifications received yet" /> : (
        <DataTable>
          <thead><tr>
            <th className={ui.th}>Received</th><th className={ui.th}>Provider</th><th className={ui.th}>Event</th>
            <th className={ui.th}>Signature</th><th className={ui.th}>Processed</th><th className={ui.th}>Details</th>
          </tr></thead>
          <tbody>
            {(events ?? []).map((e) => (
              <tr key={e.id}>
                <td className={`${ui.td} whitespace-nowrap`}>{fmtDateTime(e.received_at)}</td>
                <td className={ui.td}>{e.provider}</td>
                <td className={ui.td}>{e.event_type}<div className="text-xs text-stone">{e.event_id}</div></td>
                <td className={ui.td}><StatusBadge status={e.signature_valid ? "ok" : "danger"} tone={e.signature_valid ? "ok" : "danger"} label={e.signature_valid ? "Valid" : "Invalid"} /></td>
                <td className={ui.td}>{e.processed_at ? fmtDateTime(e.processed_at) : <span className="text-danger">{e.processing_error ?? "Not processed"}</span>}</td>
                <td className={ui.td}><details><summary className="cursor-pointer text-xs text-stone">Payload</summary><pre className="mt-2 max-w-md overflow-x-auto whitespace-pre-wrap text-[11px]">{JSON.stringify(e.payload, null, 2)}</pre></details></td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
