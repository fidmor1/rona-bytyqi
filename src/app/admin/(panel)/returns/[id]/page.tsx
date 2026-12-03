import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin, canAccess } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { Card, Field, Notice, PageHeader, StatusBadge, humanize, ui } from "@/components/admin/ui";
import { ActionButton, ActionForm } from "@/lib/admin/b-form";
import { centsToInput } from "@/lib/admin/b-common";
import { fmtDate, fmtDateTime, money2 } from "@/lib/admin/b-format";
import { CONDITION_LABELS, RETURN_TRANSITIONS } from "@/components/admin/returns/labels";
import type { ReturnStatus } from "@/lib/types";
import {
  approveReturn, closeReturn, markInTransit, markNotRestocked, markReceived, refundReturn, rejectReturn, restockItem, saveReturnNote,
} from "./actions";

export const metadata = { title: "Return" };

/* eslint-disable @typescript-eslint/no-explicit-any */

export default async function ReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin("returns");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const { data: r } = await db
    .from("return_requests")
    .select("*, orders(id, order_number, currency, full_name, locale, payment_status, total_cents, refunded_cents, created_at, delivered_at, shipping_address)")
    .eq("id", id)
    .maybeSingle();
  if (!r) notFound();
  const order = (r as any).orders;
  const status = r.status as ReturnStatus;

  const [{ data: itemRows }, { data: refunds }, { data: settingsRow }] = await Promise.all([
    db.from("return_items")
      .select("id, quantity, condition, restock, restocked_at, order_items(id, product_name, sku, size, color, quantity, unit_price_cents, line_total_cents, discount_cents, fulfilment_type, custom_measurements, variant_id)")
      .eq("return_id", id),
    db.from("refunds").select("id, amount_cents, currency, method, status, credit_note_number, external_reference, created_at").eq("return_id", id).order("created_at"),
    db.from("store_settings").select("value").eq("key", "returns").maybeSingle(),
  ]);
  const items = (itemRows ?? []) as any[];
  const returnSettings = (settingsRow?.value ?? {}) as { window_days?: number | null; made_to_order_returnable?: boolean | null };

  // Private photos: short-lived signed links created with the service role, only after requireAdmin.
  let photos: { path: string; url: string | null }[] = [];
  const paths = (r.photo_paths ?? []) as string[];
  if (paths.length) {
    const { data: signed } = await createServiceClient().storage.from("return-photos").createSignedUrls(paths, 60 * 10);
    photos = paths.map((p) => ({ path: p, url: signed?.find((s) => s.path === p)?.signedUrl ?? null }));
  }

  const suggestedCents = items.reduce((sum, it) => {
    const oi = it.order_items;
    if (!oi || it.condition === "not_received") return sum;
    return sum + Math.round((oi.line_total_cents / oi.quantity) * it.quantity);
  }, 0);
  const refundable = order ? order.total_cents - order.refunded_cents : 0;
  const hasMto = items.some((it) => it.order_items?.fulfilment_type === "made_to_order");
  const hasCustom = items.some((it) => it.order_items?.custom_measurements);
  const next = RETURN_TRANSITIONS[status] ?? [];
  const canRefund = canAccess(session.role, "payments");
  const currency = order?.currency ?? "EUR";
  const daysSinceDelivery = order?.delivered_at ? Math.floor((new Date(r.created_at).getTime() - new Date(order.delivered_at).getTime()) / 86400000) : null;

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={`Return ${r.return_number}`}
        back={{ href: "/admin/returns", label: "Returns" }}
        description={<>Requested {fmtDateTime(r.created_at)} · {r.email}</>}
        actions={<StatusBadge status={status} />}
      />

      <div className="mb-6 space-y-3">
        {hasCustom && (
          <Notice tone="warn">
            This return includes a piece <strong>made to the customer&apos;s own measurements</strong>. It usually cannot be resold as is — check your returns policy before approving.
          </Notice>
        )}
        {hasMto && !hasCustom && (
          <Notice tone={returnSettings.made_to_order_returnable === false ? "warn" : "info"}>
            This return includes <strong>made-to-order</strong> pieces.{" "}
            {returnSettings.made_to_order_returnable === false
              ? "Your settings say made-to-order pieces are not returnable."
              : returnSettings.made_to_order_returnable == null ? "You have not yet set whether made-to-order pieces are returnable (Settings → Returns)." : "Your settings allow returns of made-to-order pieces."}
          </Notice>
        )}
        {returnSettings.window_days != null && daysSinceDelivery != null && daysSinceDelivery > returnSettings.window_days && (
          <Notice tone="warn">Requested {daysSinceDelivery} days after delivery — your return window is {returnSettings.window_days} days.</Notice>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Request">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-stone">Order</dt><dd>{order ? <Link href={`/admin/orders/${order.id}`} className="underline underline-offset-4">{order.order_number}</Link> : "—"}</dd></div>
              <div><dt className="text-stone">Customer</dt><dd>{order?.full_name ?? "—"} · {order?.locale === "sq" ? "Albanian" : "English"}</dd></div>
              <div><dt className="text-stone">Reason</dt><dd>{humanize(r.reason)}</dd></div>
              <div><dt className="text-stone">Delivered</dt><dd>{order?.delivered_at ? fmtDate(order.delivered_at) : "Not recorded"}</dd></div>
              {r.explanation && <div className="sm:col-span-2"><dt className="text-stone">Customer&apos;s explanation</dt><dd className="whitespace-pre-wrap">{r.explanation}</dd></div>}
              {r.admin_instructions && <div className="sm:col-span-2"><dt className="text-stone">Instructions sent</dt><dd className="whitespace-pre-wrap">{r.admin_instructions}</dd></div>}
              {r.rejection_reason && <div className="sm:col-span-2"><dt className="text-stone">Rejection reason sent</dt><dd className="whitespace-pre-wrap">{r.rejection_reason}</dd></div>}
              {r.return_tracking && <div><dt className="text-stone">Return tracking</dt><dd>{r.return_tracking}</dd></div>}
              {r.decided_at && <div><dt className="text-stone">Decided</dt><dd>{fmtDateTime(r.decided_at)}</dd></div>}
            </dl>
          </Card>

          <Card title="Pieces">
            <ul className="divide-y divide-line">
              {items.map((it) => {
                const oi = it.order_items;
                const mto = oi?.fulfilment_type === "made_to_order";
                const custom = Boolean(oi?.custom_measurements);
                return (
                  <li key={it.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-medium">{oi?.product_name ?? "Removed item"} × {it.quantity}</div>
                        <div className="text-xs text-stone">{oi?.sku} · Size {oi?.size} · {oi?.color} · {oi ? money2(Math.round(oi.line_total_cents / oi.quantity), currency) : ""} each</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {custom ? <StatusBadge status="custom" label="Custom measurements" tone="warn" /> : mto ? <StatusBadge status="mto" label="Made to order" tone="info" /> : <StatusBadge status="ready_to_ship" label="Ready to ship" />}
                          {it.condition && <StatusBadge status={it.condition} label={CONDITION_LABELS[it.condition] ?? humanize(it.condition)} tone={it.condition === "as_new" ? "ok" : "warn"} />}
                          {it.restocked_at && <StatusBadge status="restocked" label={`Restocked ${fmtDate(it.restocked_at)}`} tone="ok" />}
                          {it.restock === false && !it.restocked_at && <StatusBadge status="not_restocked" label="Not restocked" tone="neutral" />}
                        </div>
                        {custom && (
                          <details className="mt-1 text-xs text-stone">
                            <summary className="cursor-pointer">Measurements</summary>
                            <pre className="mt-1 whitespace-pre-wrap font-sans">{Object.entries(oi.custom_measurements as Record<string, unknown>).map(([k, v]) => `${humanize(k)}: ${String(v)}`).join("\n")}</pre>
                          </details>
                        )}
                      </div>
                      {["received", "refunded", "closed"].includes(status) && !it.restocked_at && it.condition !== "not_received" && (
                        <div className="flex flex-wrap gap-2">
                          {oi?.variant_id && (
                            <ActionButton action={restockItem} fields={{ returnItemId: it.id, returnId: id }} label="Put back in stock" className={ui.btnSecondary}
                              confirm={`Add ${it.quantity} × ${oi?.product_name} (${oi?.size}) back to sellable stock?`} />
                          )}
                          {it.restock !== false && <ActionButton action={markNotRestocked} fields={{ returnItemId: it.id, returnId: id }} label="Don't restock" className={ui.btnSecondary} />}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="Customer photos">
            {photos.length === 0 ? (
              <p className="text-sm text-stone">No photos were uploaded.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((p) =>
                  p.url ? (
                    <a key={p.path} href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-sm border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt="Return photo from the customer" className="aspect-square w-full object-cover" />
                    </a>
                  ) : (
                    <div key={p.path} className="flex aspect-square items-center justify-center rounded-sm border border-line text-xs text-stone">Photo unavailable</div>
                  ),
                )}
              </div>
            )}
            {photos.length > 0 && <p className="mt-2 text-xs text-stone">Links are private and expire after 10 minutes — refresh the page to see them again.</p>}
          </Card>

          {(refunds ?? []).length > 0 && (
            <Card title="Refunds">
              <ul className="space-y-2 text-sm">
                {(refunds ?? []).map((f: any) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{money2(f.amount_cents, f.currency)} · {f.method === "provider" ? "card" : `manual${f.external_reference ? ` (${f.external_reference})` : ""}`} · {fmtDateTime(f.created_at)}</span>
                    <span className="flex items-center gap-2">
                      <StatusBadge status={f.status} />
                      {f.credit_note_number && order && (
                        <Link href={`/admin/print/orders/${order.id}/credit-notes/${f.id}`} target="_blank" className="text-xs underline underline-offset-4">Credit note {f.credit_note_number}</Link>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {next.length === 0 && <Notice>This return is closed. No further action is needed.</Notice>}

          {next.includes("approved") && (
            <Card title="Approve">
              <ActionForm action={approveReturn} submitLabel="Approve and e-mail customer" confirm="Approve this return and e-mail the instructions to the customer?">
                <input type="hidden" name="returnId" value={id} />
                <Field label="Instructions for the customer" hint="Where to send it, how to pack it, which courier, who pays postage. Sent by e-mail.">
                  <textarea name="instructions" rows={6} defaultValue={r.admin_instructions ?? ""} className={ui.textarea} />
                </Field>
              </ActionForm>
            </Card>
          )}

          {next.includes("rejected") && (
            <Card title="Reject">
              <ActionForm action={rejectReturn} submitLabel="Reject and e-mail customer" submitClassName={ui.btnDanger} confirm="Reject this return? The customer will be e-mailed your reason.">
                <input type="hidden" name="returnId" value={id} />
                <Field label="Reason (sent to the customer)"><textarea name="reason" rows={4} className={ui.textarea} /></Field>
              </ActionForm>
            </Card>
          )}

          {next.includes("in_transit") && (
            <Card title="Parcel on its way back">
              <ActionForm action={markInTransit} submitLabel="Mark as in transit">
                <input type="hidden" name="returnId" value={id} />
                <Field label="Tracking number"><input name="tracking" defaultValue={r.return_tracking ?? ""} className={ui.input} /></Field>
              </ActionForm>
            </Card>
          )}

          {next.includes("received") && (
            <Card title="Parcel received">
              <ActionForm action={markReceived} submitLabel="Mark as received">
                <input type="hidden" name="returnId" value={id} />
                <p className="mb-3 text-sm text-stone">Check each piece and record its condition.</p>
                <div className="space-y-3">
                  {items.map((it) => (
                    <Field key={it.id} label={`${it.order_items?.product_name ?? "Item"} (${it.order_items?.size ?? "—"}) × ${it.quantity}`}>
                      <select name={`condition_${it.id}`} defaultValue={it.condition ?? ""} className={ui.select}>
                        <option value="">Choose…</option>
                        {Object.entries(CONDITION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </Field>
                  ))}
                </div>
                <div className="mt-3"><Field label="Internal note (optional)"><textarea name="note" rows={2} className={ui.textarea} /></Field></div>
              </ActionForm>
            </Card>
          )}

          {next.includes("refunded") && (
            <Card title="Refund">
              {!canRefund ? (
                <p className="text-sm text-stone">Refunds can be issued by the store owner or an order manager.</p>
              ) : order && !["paid", "partially_refunded"].includes(order.payment_status) ? (
                <p className="text-sm text-stone">This order is {humanize(order.payment_status)} — nothing to refund.</p>
              ) : (
                <ActionForm action={refundReturn} submitLabel="Record refund" submitClassName={ui.btnGold} confirm="Record this refund? A credit note is issued and the customer is e-mailed.">
                  <input type="hidden" name="returnId" value={id} />
                  <p className="mb-3 text-xs text-stone">
                    Value of returned pieces: <strong>{money2(suggestedCents, currency)}</strong> (shipping and duties not included). Still refundable on this order: {money2(refundable, currency)}.
                  </p>
                  <Field label={`Amount (${currency})`}><input name="amount" inputMode="decimal" defaultValue={centsToInput(Math.min(suggestedCents, refundable))} className={ui.input} /></Field>
                  <div className="mt-3">
                    <Field label="How">
                      <select name="mode" defaultValue="manual" className={ui.select}>
                        <option value="manual">I already sent the money back (bank / transfer)</option>
                        <option value="provider">Refund the card automatically</option>
                      </select>
                    </Field>
                  </div>
                  <div className="mt-3">
                    <Field label="Reference of your refund transfer" hint="Required for manual refunds."><input name="externalReference" className={ui.input} /></Field>
                  </div>
                </ActionForm>
              )}
            </Card>
          )}

          {next.includes("closed") && (
            <Card title="Close return">
              <ActionForm action={closeReturn} submitLabel="Close return" submitClassName={ui.btnSecondary} confirm="Close this return?">
                <input type="hidden" name="returnId" value={id} />
                <Field label="Note (optional)"><textarea name="note" rows={2} className={ui.textarea} /></Field>
                <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="shareNote" className={ui.checkbox} /> Include this note in the e-mail to the customer</label>
              </ActionForm>
            </Card>
          )}

          <Card title="Internal note">
            <ActionForm action={saveReturnNote} submitLabel="Save note" submitClassName={ui.btnSecondary}>
              <input type="hidden" name="returnId" value={id} />
              <textarea name="note" rows={3} defaultValue={r.internal_note ?? ""} className={ui.textarea} />
              <p className="mt-1 text-xs text-stone">Only visible to your team.</p>
            </ActionForm>
          </Card>
        </div>
      </div>
    </div>
  );
}
