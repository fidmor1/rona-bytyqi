import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Notice, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionButton, ActionForm } from "@/lib/admin/b-form";
import { cleanSearch } from "@/lib/admin/b-common";
import { fmtDateTime, localInputToIso } from "@/lib/admin/b-format";
import { SettingsTabs } from "@/components/admin/settings/tabs";
import { listAdapters, testGatewayAllowed } from "@/lib/payments/registry";
import { CARRIERS } from "@/lib/shipping/carriers";
import { serverEnv } from "@/lib/env";
import { retryEmail, sendQueuedNow } from "./actions";

export const metadata = { title: "System" };

/* eslint-disable @typescript-eslint/no-explicit-any */

const VIEWS = [
  { key: "status", label: "Integrations" },
  { key: "emails", label: "E-mail queue" },
  { key: "errors", label: "Error log" },
  { key: "audit", label: "Activity log" },
] as const;
const PAGE = 50;

function Row({ label, ok, detail }: { label: string; ok: boolean | "warn"; detail: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
      <span className="font-medium">{label}</span>
      <span className="flex max-w-xl flex-wrap items-center justify-end gap-2 text-right text-xs text-stone">
        {detail}
        <StatusBadge status={ok === true ? "active" : ok === "warn" ? "pending" : "failed"} label={ok === true ? "OK" : ok === "warn" ? "Check" : "Not set up"} />
      </span>
    </li>
  );
}

function Json({ v }: { v: unknown }) {
  if (v == null) return null;
  return <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-porcelain p-2 text-[11px]">{JSON.stringify(v, null, 2)}</pre>;
}

export default async function SystemPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("settings");
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.key === sp.view) ? sp.view! : "status";
  const page = Math.max(1, Number(sp.page) || 1);
  const db = await createClient();

  return (
    <div className="max-w-6xl">
      <PageHeader title="Settings" />
      <SettingsTabs active="system" />
      <nav className="mb-6 flex flex-wrap gap-2 text-xs">
        {VIEWS.map((v) => (
          <Link key={v.key} href={`?view=${v.key}`} className={`rounded-full border px-3 py-1.5 ${view === v.key ? "border-ink text-ink" : "border-line text-stone hover:border-ink"}`}>{v.label}</Link>
        ))}
      </nav>
      {view === "status" && <StatusView />}
      {view === "emails" && <EmailsView db={db} status={sp.status} page={page} />}
      {view === "errors" && <ErrorsView db={db} q={cleanSearch(sp.q)} page={page} />}
      {view === "audit" && <AuditView db={db} sp={sp} page={page} />}
    </div>
  );
}

async function StatusView() {
  const emailProvider = serverEnv.emailProvider;
  const emailOk = emailProvider === "resend" ? Boolean(serverEnv.resendApiKey && serverEnv.emailFrom) : false;
  const adapters = listAdapters().map((a) => ({ id: a.id, kind: a.kind, ...a.describe() }));
  const testGw = testGatewayAllowed();
  return (
    <div className="space-y-6">
      <Card title="E-mail">
        <ul className="divide-y divide-line">
          <Row
            label="Sending provider"
            ok={emailOk ? true : emailProvider === "log" ? "warn" : false}
            detail={emailProvider === "resend" ? `Resend · ${serverEnv.resendApiKey ? "API key present" : "API key missing"} · from ${serverEnv.emailFrom ?? "not set"}` : emailProvider === "log" ? "Development mode: e-mails are only written to the server log, not sent" : "EMAIL_PROVIDER not set — e-mails are queued but not sent"}
          />
          <Row label="Staff notification address" ok={serverEnv.staffNotificationEmail ? true : "warn"} detail={serverEnv.staffNotificationEmail ? "Set" : "STAFF_NOTIFICATION_EMAIL not set — no alert e-mails to the team"} />
        </ul>
      </Card>
      <Card title="Payments">
        <ul className="divide-y divide-line">
          {adapters.map((a) => (
            <Row
              key={a.id}
              label={`${a.id} (${a.kind === "card" ? "card" : "manual transfer"})`}
              ok={a.configured}
              detail={<>{a.missing.length > 0 && <span>Missing: {a.missing.join(", ")}.</span>} {a.notes.join(" ")}</>}
            />
          ))}
          <Row label="Test payment gateway" ok={testGw ? "warn" : true} detail={testGw ? "ON — card checkout uses the fake test gateway. Must be off in production." : "Off"} />
        </ul>
        <p className="mt-2 text-xs text-stone">Card payments are not live until the bank integration is built and tested with the bank&apos;s test credentials.</p>
      </Card>
      <Card title="Couriers">
        <ul className="divide-y divide-line">
          {CARRIERS.map((c) => {
            const keys = c.apiEnv.length > 0 && c.apiEnv.every((k) => Boolean(process.env[k]));
            return (
              <Row key={c.id} label={c.name} ok={c.apiImplemented && keys ? true : "warn"}
                detail={c.apiEnv.length === 0 ? "Manual tracking numbers" : `Credentials ${keys ? "present" : "not set"} · API ${c.apiImplemented ? "connected" : "not built — manual labels and tracking"}`} />
            );
          })}
        </ul>
      </Card>
      <Card title="Scheduled jobs">
        <ul className="divide-y divide-line">
          <Row label="CRON_SECRET" ok={Boolean(serverEnv.cronSecret)} detail={serverEnv.cronSecret ? "Set — e-mail sending, reservation expiry and exchange-rate sync can run on schedule" : "Not set — scheduled jobs are refused, so e-mails, expired reservations and exchange rates are not processed automatically"} />
        </ul>
      </Card>
    </div>
  );
}

async function EmailsView({ db, status, page }: { db: any; status?: string; page: number }) {
  const statuses = ["queued", "sending", "sent", "failed", "skipped"];
  const st = statuses.includes(status ?? "") ? status! : "problems";
  const counts = await Promise.all(statuses.map(async (s) => {
    const { count } = await db.from("email_outbox").select("id", { count: "exact", head: true }).eq("status", s);
    return [s, count ?? 0] as const;
  }));
  let q = db.from("email_outbox").select("id, to_email, template_key, locale, status, attempts, last_error, created_at, sent_at, send_after, order_id", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  q = st === "problems" ? q.in("status", ["failed", "queued", "skipped"]) : q.eq("status", st);
  const { data, count } = await q;
  const failed = counts.find(([s]) => s === "failed")?.[1] ?? 0;

  return (
    <Card
      title="E-mail queue"
      actions={
        <div className="flex flex-wrap gap-2">
          {failed > 0 && <ActionButton action={retryEmail} fields={{ emailId: "all-failed" }} label={`Retry all ${failed} failed`} className={ui.btnSecondary} />}
          <ActionForm action={sendQueuedNow} submitLabel="Send queued now" pendingLabel="Sending…" submitClassName={ui.btnSecondary} className="space-y-1" />
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <Link href="?view=emails" className={`rounded-full border px-3 py-1 ${st === "problems" ? "border-ink" : "border-line text-stone"}`}>Needs attention</Link>
        {counts.map(([s, n]) => (
          <Link key={s} href={`?view=emails&status=${s}`} className={`rounded-full border px-3 py-1 ${st === s ? "border-ink" : "border-line text-stone"}`}>{s} ({n})</Link>
        ))}
      </div>
      {(data ?? []).length === 0 ? <p className="text-sm text-stone">Nothing here.</p> : (
        <div className="overflow-x-auto">
          <table className={ui.table}>
            <thead><tr><th className={ui.th}>E-mail</th><th className={ui.th}>To</th><th className={ui.th}>Status</th><th className={ui.th}>Created</th><th className={ui.th} /></tr></thead>
            <tbody>
              {(data ?? []).map((e: any) => (
                <tr key={e.id}>
                  <td className={ui.td}>{e.template_key} <span className="text-xs text-stone">({e.locale})</span>{e.order_id && <div><Link href={`/admin/orders/${e.order_id}`} className="text-xs underline">order</Link></div>}</td>
                  <td className={ui.td}>{e.to_email}</td>
                  <td className={ui.td}>
                    <StatusBadge status={e.status === "sent" ? "active" : e.status === "failed" ? "failed" : "pending"} label={e.status} />
                    <div className="text-xs text-stone">{e.attempts} attempt(s){e.sent_at ? ` · sent ${fmtDateTime(e.sent_at)}` : ""}</div>
                    {e.last_error && <div className="max-w-sm text-xs text-danger">{String(e.last_error).slice(0, 300)}</div>}
                  </td>
                  <td className={ui.td}>{fmtDateTime(e.created_at)}</td>
                  <td className={ui.td}>{["failed", "skipped"].includes(e.status) && <ActionButton action={retryEmail} fields={{ emailId: e.id }} label="Retry" className={ui.btnSecondary} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} count={count ?? 0} base={`?view=emails${st !== "problems" ? `&status=${st}` : ""}`} />
      <p className="mt-3 text-xs text-stone">“Skipped” usually means the e-mail template is switched off or the address was invalid.</p>
    </Card>
  );
}

async function ErrorsView({ db, q, page }: { db: any; q: string; page: number }) {
  let query = db.from("error_logs").select("*", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (q) query = query.or(`source.ilike.%${q}%,message.ilike.%${q}%`);
  const { data, count } = await query;
  return (
    <Card title="Error log">
      <form method="get" className="mb-4 flex gap-2">
        <input type="hidden" name="view" value="errors" />
        <input name="q" defaultValue={q} placeholder="Search source or message" className={`${ui.input} w-72`} />
        <button className={ui.btnSecondary}>Search</button>
      </form>
      {(data ?? []).length === 0 ? <Notice tone="ok">No errors recorded.</Notice> : (
        <ul className="divide-y divide-line">
          {(data ?? []).map((e: any) => (
            <li key={e.id} className="py-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{e.source}</span><span className="text-xs text-stone">{fmtDateTime(e.created_at)}</span></div>
              <div className="text-danger">{e.message}</div>
              {e.context && Object.keys(e.context).length > 0 && <details className="text-xs"><summary className="cursor-pointer text-stone">Details</summary><Json v={e.context} /></details>}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} count={count ?? 0} base={`?view=errors${q ? `&q=${encodeURIComponent(q)}` : ""}`} />
    </Card>
  );
}

async function AuditView({ db, sp, page }: { db: any; sp: Record<string, string | undefined>; page: number }) {
  const entity = cleanSearch(sp.entity);
  const action = cleanSearch(sp.action);
  const actor = cleanSearch(sp.actor);
  const entityId = cleanSearch(sp.entityId);
  const from = localInputToIso(sp.from);
  const to = localInputToIso(sp.to);
  let q = db.from("audit_logs").select("*", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (entity) q = q.eq("entity", entity);
  if (action) q = q.ilike("action", `%${action}%`);
  if (actor) q = q.ilike("actor_label", `%${actor}%`);
  if (entityId) q = q.eq("entity_id", entityId);
  if (from && from !== "invalid") q = q.gte("created_at", from);
  if (to && to !== "invalid") q = q.lt("created_at", new Date(Date.parse(to) + 86400000).toISOString());
  const { data, count } = await q;
  const params = new URLSearchParams(Object.entries({ view: "audit", entity, action, actor, entityId, from: sp.from ?? "", to: sp.to ?? "" }).filter(([, v]) => v) as [string, string][]);

  return (
    <Card title="Activity log">
      <form method="get" className="mb-4 grid gap-2 sm:grid-cols-6">
        <input type="hidden" name="view" value="audit" />
        <input name="entity" defaultValue={entity} placeholder="Area (e.g. orders)" className={ui.input} />
        <input name="action" defaultValue={action} placeholder="Action (e.g. refund)" className={ui.input} />
        <input name="actor" defaultValue={actor} placeholder="Who (e-mail)" className={ui.input} />
        <input name="entityId" defaultValue={entityId} placeholder="Record ID" className={ui.input} />
        <input type="date" name="from" defaultValue={sp.from ?? ""} className={ui.input} aria-label="From" />
        <input type="date" name="to" defaultValue={sp.to ?? ""} className={ui.input} aria-label="To" />
        <div className="sm:col-span-6"><button className={ui.btnSecondary}>Filter</button></div>
      </form>
      {(data ?? []).length === 0 ? <p className="text-sm text-stone">No activity matches.</p> : (
        <ul className="divide-y divide-line">
          {(data ?? []).map((a: any) => (
            <li key={a.id} className="py-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span><span className="font-medium">{a.action}</span> <span className="text-stone">on {a.entity}{a.entity_id ? ` ${String(a.entity_id).slice(0, 40)}` : ""}</span></span>
                <span className="text-xs text-stone">{a.actor_label ?? "system"} · {fmtDateTime(a.created_at)}</span>
              </div>
              {(a.before || a.after) && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-stone">Changes</summary>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {a.before && <div><div className="text-stone">Before</div><Json v={a.before} /></div>}
                    {a.after && <div><div className="text-stone">After</div><Json v={a.after} /></div>}
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} count={count ?? 0} base={`?${params}`} />
    </Card>
  );
}

function Pager({ page, count, base }: { page: number; count: number; base: string }) {
  const pages = Math.max(1, Math.ceil(count / PAGE));
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-stone">
      <span>Page {page} of {pages} · {count} entries</span>
      <span className="flex gap-3">
        {page > 1 && <Link href={`${base}&page=${page - 1}`} className="hover:text-ink">← Newer</Link>}
        {page < pages && <Link href={`${base}&page=${page + 1}`} className="hover:text-ink">Older →</Link>}
      </span>
    </div>
  );
}
