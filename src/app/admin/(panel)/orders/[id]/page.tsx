import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin, canAccess } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Money, Notice, PageHeader, StatusBadge, humanize, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { countryName, fmtDateTime, fmtDay } from "@/lib/admin/b-format";
import { centsToInput } from "@/lib/admin/b-common";
import { CARRIERS, getCarrier, trackingUrlFor } from "@/lib/shipping/carriers";
import { ORDER_STATUSES } from "@/lib/types";
import type { Address } from "@/lib/types";
import {
  addOrderNote, addShipment, cancelOrder, clearAttention, refundOrder, resendOrderEmail, updateOrderStatus, updateShipmentStatus,
} from "./actions";

export const metadata = { title: "Order" };

function AddressBlock({ a }: { a: Address | null }) {
  if (!a) return <span className="text-mist">—</span>;
  return (
    <address className="not-italic leading-relaxed">
      {a.full_name}<br />
      {a.line1}{a.line2 ? <>, {a.line2}</> : null}<br />
      {[a.postal_code, a.city].filter(Boolean).join(" ")}{a.region ? `, ${a.region}` : ""}<br />
      {countryName(a.country)}
      {a.phone && <><br />{a.phone}</>}
    </address>
  );
}

const SHIPMENT_STATUSES = ["label_created", "in_transit", "out_for_delivery", "delivered", "exception", "returned_to_sender"];

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin("orders");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const canPay = canAccess(session.role, "payments");
  const { data: o } = await db.from("orders").select("*").eq("id", id).maybeSingle();
  if (!o) notFound();
  const [{ data: items }, { data: events }, { data: shipments }, { data: jobs }, paymentsRes, refundsRes, { data: method }] = await Promise.all([
    db.from("order_items").select("*").eq("order_id", id).order("created_at"),
    db.from("order_events").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db.from("shipments").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db.from("production_jobs").select("*").eq("order_id", id).order("created_at"),
    canPay ? db.from("payments").select("*").eq("order_id", id).order("created_at") : Promise.resolve({ data: [] }),
    canPay ? db.from("refunds").select("*").eq("order_id", id).order("created_at") : Promise.resolve({ data: [] }),
    db.from("payment_methods").select("code, kind, display_name").eq("code", o.payment_method).maybeSingle(),
  ]);
  const payments = paymentsRes.data ?? [];
  const refunds = (refundsRes.data ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const tb = (o.tax_breakdown ?? {}) as Record<string, unknown>;
  const paid = ["paid", "partially_refunded"].includes(o.payment_status);
  const refundable = o.total_cents - o.refunded_cents;
  const isCard = method?.kind === "card";
  const closed = ["cancelled", "returned"].includes(o.status);

  return (
    <div>
      <PageHeader
        back={{ href: "/admin/orders", label: "Orders" }}
        title={`Order ${o.order_number}`}
        description={<>Placed {fmtDateTime(o.created_at)} · {o.locale === "sq" ? "Albanian" : "English"} storefront · {o.email}</>}
        actions={
          <>
            <a className={ui.btnSecondary} href={`/admin/print/orders/${o.id}/packing-slip`} target="_blank">Packing slip</a>
            {o.invoice_number && <a className={ui.btnSecondary} href={`/admin/print/orders/${o.id}/invoice`} target="_blank">Invoice</a>}
            {o.shipping_address?.country !== "XK" && <a className={ui.btnSecondary} href={`/admin/print/orders/${o.id}/commercial-invoice`} target="_blank">Commercial invoice</a>}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <StatusBadge status={o.status} />
        <StatusBadge status={o.payment_status} label={`Payment: ${humanize(o.payment_status)}`} />
        {o.has_made_to_order && <StatusBadge status="made_to_order" label="Contains made to order" />}
        <StatusBadge status="neutral" tone="neutral" label={`${o.incoterm} · ${o.shipping_method_name ?? "—"}`} />
      </div>

      {o.requires_attention && (
        <div className="mb-6 rounded-sm border border-gold bg-[#fbf3e3] p-4">
          <p className="text-sm"><strong>Needs attention:</strong> {o.attention_reason ?? "Please review this order."}</p>
          <ActionForm action={clearAttention} submitLabel="Mark as resolved" className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start" submitClassName={ui.btnSecondary}>
            <input type="hidden" name="orderId" value={o.id} />
            <input name="note" placeholder="How was it resolved? (e.g. duplicate refunded, ref …)" className={`${ui.input} sm:max-w-md`} />
          </ActionForm>
        </div>
      )}

      {o.status === "awaiting_payment" && (
        <div className="mb-6">
          <Notice tone="warn">
            Waiting for payment{method?.kind === "manual_transfer" ? " by money transfer — verify received funds in Payments" : ""}.
            {o.reservation_expires_at && <> Items are reserved until <strong>{fmtDateTime(o.reservation_expires_at)}</strong>; after that the order is cancelled automatically unless the customer has submitted a transfer reference.</>}
          </Notice>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title={`Items (${(items ?? []).reduce((s, i) => s + i.quantity, 0)})`}>
            <ul className="divide-y divide-line">
              {(items ?? []).map((i) => (
                <li key={i.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{i.product_name}</span>
                      <StatusBadge status={i.fulfilment_type} label={i.fulfilment_type === "made_to_order" ? "Made to order" : "Ready to ship"} />
                      {i.returned_quantity > 0 && <StatusBadge status="returned" label={`${i.returned_quantity} returned`} />}
                    </div>
                    <div className="mt-1 text-sm text-stone">SKU {i.sku} · Size <strong className="text-ink">{i.size}</strong> · Colour <strong className="text-ink">{i.color}</strong> · Qty <strong className="text-ink">{i.quantity}</strong></div>
                    <div className="mt-1 text-xs text-stone">Expected dispatch {fmtDay(i.estimated_dispatch_from)}{i.estimated_dispatch_to && i.estimated_dispatch_to !== i.estimated_dispatch_from ? ` – ${fmtDay(i.estimated_dispatch_to)}` : ""}</div>
                    {i.custom_measurements && Object.keys(i.custom_measurements).length > 0 && (
                      <div className="mt-2 rounded-sm border border-gold/50 bg-[#fbf6ec] p-3 text-sm">
                        <div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-gold-deep">Custom measurements</div>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                          {Object.entries(i.custom_measurements as Record<string, string>).map(([k, v]) => (
                            <div key={k}><dt className="inline text-stone">{humanize(k)}:</dt> <dd className="inline">{v}</dd></div>
                          ))}
                        </dl>
                      </div>
                    )}
                  </div>
                  <div className="text-right text-sm">
                    <Money cents={i.line_total_cents} currency={o.currency} />
                    <div className="text-xs text-stone"><Money cents={i.unit_price_cents} currency={o.currency} /> each</div>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-5 space-y-1.5 border-t border-line pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-stone">Subtotal</dt><dd><Money cents={o.subtotal_cents} currency={o.currency} /></dd></div>
              {o.discount_cents > 0 && <div className="flex justify-between"><dt className="text-stone">Discount {o.discount_code ? `(${o.discount_code})` : ""}</dt><dd>−<Money cents={o.discount_cents} currency={o.currency} /></dd></div>}
              <div className="flex justify-between"><dt className="text-stone">Shipping · {o.shipping_method_name ?? "—"}</dt><dd><Money cents={o.shipping_cents} currency={o.currency} /></dd></div>
              {o.tax_cents > 0 && <div className="flex justify-between"><dt className="text-stone">VAT{tb.vat_rate != null ? ` (${String(tb.vat_rate)}%)` : ""}{tb.treatment === "ioss" ? " · IOSS" : ""}</dt><dd><Money cents={o.tax_cents} currency={o.currency} /></dd></div>}
              {o.duties_cents > 0 && <div className="flex justify-between"><dt className="text-stone">Import duties{tb.duty_rate != null ? ` (${String(tb.duty_rate)}%)` : ""}</dt><dd><Money cents={o.duties_cents} currency={o.currency} /></dd></div>}
              <div className="flex justify-between border-t border-line pt-2 text-base font-medium"><dt>Total charged</dt><dd><Money cents={o.total_cents} currency={o.currency} /></dd></div>
              {o.refunded_cents > 0 && <div className="flex justify-between text-danger"><dt>Refunded</dt><dd>−<Money cents={o.refunded_cents} currency={o.currency} /></dd></div>}
            </dl>
            <div className="mt-4 rounded-sm bg-porcelain p-3 text-xs text-stone">
              Tax treatment: <strong className="text-ink">{humanize(String(tb.treatment ?? "not configured"))}</strong>
              {tb.rule && typeof tb.rule === "object" ? <> · rule {(tb.rule as { code?: string }).code}</> : <> · no active tax rule matched</>}
              {Number(tb.included_vat_eur_cents ?? 0) > 0 && <> · VAT included in prices: <Money cents={Number(tb.included_vat_eur_cents)} currency="EUR" /></>}
              {o.currency !== "EUR" && <> · EUR equivalent <Money cents={o.total_eur_cents} currency="EUR" /> at {Number(o.fx_rate).toFixed(4)}</>}
              {o.display_currency !== o.currency && <> · customer browsed in {o.display_currency}</>}
              {o.incoterm === "DAP" && o.shipping_address?.country !== "XK" && <> · DAP: the customer pays any import charges on delivery</>}
            </div>
          </Card>

          {(jobs ?? []).length > 0 && (
            <Card title="Production" actions={<Link href="/admin/production" className="text-xs uppercase tracking-[0.12em] text-stone hover:text-ink">Production board →</Link>}>
              <ul className="divide-y divide-line text-sm">
                {(jobs ?? []).map((j) => {
                  const item = (items ?? []).find((i) => i.id === j.order_item_id);
                  return (
                    <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                      <span>{item?.product_name} · {item?.size}/{item?.color} × {j.quantity}</span>
                      <span className="flex items-center gap-3 text-stone">
                        Week of {fmtDay(j.week_start)} · ready ~{fmtDay(j.estimated_completion)} <StatusBadge status={j.status} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <Card title="Shipments">
            {(shipments ?? []).length === 0 && <p className="mb-4 text-sm text-stone">No shipment yet. Create the label in the courier&apos;s portal, then enter the tracking number below.</p>}
            <div className="space-y-4">
              {(shipments ?? []).map((s) => {
                const url = trackingUrlFor(s.carrier, s.tracking_number, s.tracking_url);
                return (
                  <div key={s.id} className="rounded-sm border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm">
                        <strong>{getCarrier(s.carrier).name}</strong>{s.service ? ` · ${s.service}` : ""} · {s.tracking_number}
                        {url && <> · <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-4">Track ↗</a></>}
                      </div>
                      <StatusBadge status={s.status} />
                    </div>
                    <div className="mt-1 text-xs text-stone">
                      {s.incoterm}{s.weight_grams ? ` · ${s.weight_grams} g` : ""}{s.length_cm ? ` · ${s.length_cm}×${s.width_cm}×${s.height_cm} cm` : ""}
                      {s.shipped_at ? ` · shipped ${fmtDateTime(s.shipped_at)}` : ""}{s.delivered_at ? ` · delivered ${fmtDateTime(s.delivered_at)}` : ""}
                    </div>
                    <ActionForm action={updateShipmentStatus} submitLabel="Update" className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr_auto] sm:items-start sm:space-y-0" submitClassName={ui.btnSecondary}>
                      <input type="hidden" name="shipmentId" value={s.id} />
                      <input type="hidden" name="orderId" value={o.id} />
                      <select name="status" defaultValue={s.status} className={ui.select} aria-label="Shipment status">
                        {SHIPMENT_STATUSES.map((st) => <option key={st} value={st}>{humanize(st)}</option>)}
                      </select>
                      <input name="description" placeholder="Note (optional)" className={ui.input} />
                      <label className="flex items-center gap-2 text-xs text-stone sm:col-span-3"><input type="checkbox" name="notify" defaultChecked className={ui.checkbox} /> E-mail the customer when delivered</label>
                    </ActionForm>
                  </div>
                );
              })}
            </div>
            {paid && !closed && (
              <details className="mt-5 rounded-sm border border-dashed border-line p-4" open={(shipments ?? []).length === 0 && o.status === "ready_for_dispatch"}>
                <summary className="cursor-pointer text-sm font-medium">+ Add shipment / tracking number</summary>
                <ActionForm action={addShipment} submitLabel="Save shipment" className="mt-4">
                  <input type="hidden" name="orderId" value={o.id} />
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Carrier">
                      <select name="carrier" className={ui.select} defaultValue="dhl">
                        {CARRIERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Service"><input name="service" placeholder="e.g. Express Worldwide" className={ui.input} /></Field>
                    <Field label="Incoterm">
                      <select name="incoterm" defaultValue={o.incoterm} className={ui.select}><option>DAP</option><option>DDP</option></select>
                    </Field>
                    <Field label="Tracking number" className="sm:col-span-2"><input name="trackingNumber" required className={ui.input} /></Field>
                    <Field label="Tracking link" hint="Only for couriers without a built-in link"><input name="trackingUrl" type="url" className={ui.input} /></Field>
                    <Field label="Weight (g)"><input name="weightGrams" inputMode="numeric" className={ui.input} /></Field>
                    <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                      <Field label="L (cm)"><input name="lengthCm" inputMode="decimal" className={ui.input} /></Field>
                      <Field label="W (cm)"><input name="widthCm" inputMode="decimal" className={ui.input} /></Field>
                      <Field label="H (cm)"><input name="heightCm" inputMode="decimal" className={ui.input} /></Field>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-6 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" name="markShipped" defaultChecked className={ui.checkbox} /> Mark order as shipped</label>
                    <label className="flex items-center gap-2"><input type="checkbox" name="notify" defaultChecked className={ui.checkbox} /> E-mail tracking to the customer</label>
                  </div>
                </ActionForm>
              </details>
            )}
          </Card>

          <Card title="Timeline">
            <ActionForm action={addOrderNote} submitLabel="Add internal note" resetOnSuccess className="mb-6" submitClassName={ui.btnSecondary}>
              <input type="hidden" name="orderId" value={o.id} />
              <textarea name="note" placeholder="Internal note — never shown to the customer" className={ui.textarea} />
            </ActionForm>
            <ol className="space-y-4 border-l border-line pl-5">
              {(events ?? []).map((e) => (
                <li key={e.id} className="relative text-sm">
                  <span className={`absolute -left-[25px] top-1.5 h-2 w-2 rounded-full ${e.type === "note" ? "bg-gold" : e.type === "payment" ? "bg-success" : "bg-mist"}`} />
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{e.type === "note" ? "Note" : e.to_status ? humanize(e.to_status) : humanize(e.type)}</span>
                    <span className="text-xs text-stone">{fmtDateTime(e.created_at)} · {e.actor_label ?? "system"}{e.is_customer_visible ? " · visible to customer" : ""}</span>
                  </div>
                  {e.message && <p className="mt-0.5 whitespace-pre-line text-charcoal">{e.message}</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Customer">
            <div className="space-y-4 text-sm">
              <div>
                <div className="font-medium">{o.full_name}</div>
                <a href={`mailto:${o.email}`} className="text-stone underline-offset-4 hover:underline">{o.email}</a><br />
                <a href={`tel:${o.phone}`} className="text-stone">{o.phone}</a>
                {o.customer_id && <div className="mt-1"><Link href={`/admin/customers/${o.customer_id}`} className="text-xs uppercase tracking-[0.12em] text-stone hover:text-ink">Customer profile →</Link></div>}
              </div>
              <div><div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-stone">Delivery address</div><AddressBlock a={o.shipping_address} /></div>
              {o.billing_address && JSON.stringify(o.billing_address) !== JSON.stringify(o.shipping_address) && (
                <div><div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-stone">Billing address</div><AddressBlock a={o.billing_address} /></div>
              )}
              {o.customer_note && <div className="rounded-sm bg-porcelain p-3"><div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-stone">Customer note</div>{o.customer_note}</div>}
              <div className="text-xs text-stone">Marketing e-mails: {o.marketing_opt_in ? "agreed" : "not agreed"}</div>
            </div>
          </Card>

          <Card title="Status">
            <ActionForm action={updateOrderStatus} submitLabel="Update status">
              <input type="hidden" name="orderId" value={o.id} />
              <select name="status" defaultValue={o.status} className={ui.select} aria-label="New status" disabled={o.status === "cancelled"}>
                {ORDER_STATUSES.filter((s) => s !== "cancelled").map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
              </select>
              <input name="note" placeholder="Message (optional, visible to the customer)" className={ui.input} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked className={ui.checkbox} /> Notify the customer by e-mail</label>
              <p className="text-xs text-stone">Production, shipped and delivered statuses require a confirmed payment. Customers are e-mailed for: in production, shipped, delivered.</p>
            </ActionForm>
            <div className="mt-5 border-t border-line pt-4">
              <ActionForm action={resendOrderEmail} submitLabel="Send e-mail" submitClassName={ui.btnSecondary} className="space-y-2">
                <input type="hidden" name="orderId" value={o.id} />
                <select name="template" className={ui.select} aria-label="E-mail to resend" defaultValue={paid ? "payment_confirmed" : "order_confirmation"}>
                  <option value="order_confirmation">Order confirmation / payment instructions</option>
                  <option value="payment_confirmed">Payment confirmation</option>
                  <option value="production_started">Production started</option>
                  <option value="order_shipped">Dispatch & tracking</option>
                  <option value="order_delivered">Delivered</option>
                </select>
              </ActionForm>
            </div>
          </Card>

          {canPay && (
            <Card title="Payment" actions={<Link href={`/admin/payments?q=${o.order_number}`} className="text-xs uppercase tracking-[0.12em] text-stone hover:text-ink">Payments →</Link>}>
              <ul className="space-y-3 text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="rounded-sm border border-line p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span>{humanize(p.method_code)} · <Money cents={p.amount_cents} currency={p.currency} /></span>
                      <StatusBadge status={p.status} />
                    </div>
                    <div className="mt-1 space-y-0.5 text-xs text-stone">
                      {p.customer_reference && <div>Customer reference: <strong className="text-ink">{p.customer_reference}</strong></div>}
                      {p.provider_payment_id && <div>Transaction: {p.provider_payment_id}</div>}
                      {p.received_amount_cents != null && <div>Received: {(p.received_amount_cents / 100).toFixed(2)} {p.received_currency}</div>}
                      {p.verified_at && <div>Verified {fmtDateTime(p.verified_at)} by {p.verified_by_label}</div>}
                      {p.failure_reason && <div className="text-danger">{p.failure_reason}</div>}
                    </div>
                    {p.status === "processing" || (p.status === "pending" && method?.kind === "manual_transfer") ? (
                      <Link href={`/admin/payments/${p.id}`} className={`${ui.btnPrimary} mt-3 w-full`}>Verify transfer</Link>
                    ) : null}
                  </li>
                ))}
              </ul>
              {refunds.length > 0 && (
                <div className="mt-4 border-t border-line pt-3 text-sm">
                  <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-stone">Refunds</div>
                  <ul className="space-y-2">
                    {refunds.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2">
                        <span><Money cents={r.amount_cents} currency={r.currency} /> · {r.method} <span className="text-xs text-stone">{fmtDateTime(r.created_at)}</span></span>
                        <span className="flex items-center gap-2">
                          <StatusBadge status={r.status === "succeeded" ? "paid" : r.status} label={humanize(r.status)} />
                          {r.credit_note_number && <a href={`/admin/print/orders/${o.id}/credit-notes/${r.id}`} target="_blank" className="text-xs underline">{r.credit_note_number}</a>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {paid && refundable > 0 && (
                <details className="mt-4 border-t border-line pt-4">
                  <summary className="cursor-pointer text-sm font-medium">Refund</summary>
                  <ActionForm action={refundOrder} submitLabel="Issue refund" confirm="Issue this refund? A credit note is created and the customer is e-mailed." className="mt-3" submitClassName={ui.btnDanger}>
                    <input type="hidden" name="orderId" value={o.id} />
                    <Field label={`Amount (${o.currency})`} hint={`Up to ${(refundable / 100).toFixed(2)} ${o.currency}`}>
                      <input name="amount" inputMode="decimal" defaultValue={centsToInput(refundable)} className={ui.input} />
                    </Field>
                    <Field label="Reason"><input name="reason" className={ui.input} placeholder="e.g. Return RET-26-00012" /></Field>
                    <Field label="How">
                      <select name="mode" className={ui.select} defaultValue={isCard ? "provider" : "manual"}>
                        {isCard && <option value="provider">Refund to card through the bank integration</option>}
                        <option value="manual">I already sent the money back (record manually)</option>
                      </select>
                    </Field>
                    <Field label="Reference of the money sent back" hint="Required for manual refunds"><input name="externalReference" className={ui.input} /></Field>
                  </ActionForm>
                </details>
              )}
            </Card>
          )}

          {!closed && !["shipped", "delivered"].includes(o.status) && (
            <Card title="Cancel order">
              <ActionForm action={cancelOrder} submitLabel="Cancel order" submitClassName={ui.btnDanger}
                confirm="Cancel this order? Reserved stock and production capacity will be released.">
                <input type="hidden" name="orderId" value={o.id} />
                <input name="reason" placeholder="Reason (shown to the customer)" className={ui.input} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked className={ui.checkbox} /> E-mail the customer</label>
                {paid && <p className="text-xs text-danger">This order is paid — after cancelling, issue the refund above.</p>}
              </ActionForm>
            </Card>
          )}

          <Card title="Key dates">
            <dl className="space-y-1.5 text-sm">
              {[["Placed", o.created_at], ["Paid", o.paid_at], ["Shipped", o.shipped_at], ["Delivered", o.delivered_at], ["Cancelled", o.cancelled_at]].map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt className="text-stone">{k}</dt><dd>{fmtDateTime(v)}</dd></div>
              ))}
              <div className="flex justify-between"><dt className="text-stone">Expected dispatch</dt><dd>{fmtDay(o.estimated_dispatch_from)}{o.estimated_dispatch_to && o.estimated_dispatch_to !== o.estimated_dispatch_from ? ` – ${fmtDay(o.estimated_dispatch_to)}` : ""}</dd></div>
              {o.invoice_number && <div className="flex justify-between"><dt className="text-stone">Invoice</dt><dd>{o.invoice_number}</dd></div>}
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
