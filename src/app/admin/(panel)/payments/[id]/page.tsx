import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Money, Notice, PageHeader, StatusBadge, humanize, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { centsToInput } from "@/lib/admin/b-common";
import { fmtDateTime } from "@/lib/admin/b-format";
import { confirmTransfer, rejectPayment } from "../actions";

export const metadata = { title: "Payment" };

export default async function PaymentDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("payments");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const { data: p } = await db.from("payments").select("*, orders(id, order_number, full_name, email, phone, status, payment_status, total_cents, currency, reservation_expires_at, created_at)").eq("id", id).maybeSingle();
  if (!p) notFound();
  const o = (Array.isArray(p.orders) ? p.orders[0] : p.orders) as {
    id: string; order_number: string; full_name: string; email: string; phone: string; status: string; payment_status: string;
    total_cents: number; currency: string; reservation_expires_at: string | null; created_at: string;
  };
  const { data: method } = await db.from("payment_methods").select("kind, display_name").eq("code", p.method_code).single();
  const manual = method?.kind === "manual_transfer";
  const open = ["pending", "processing", "failed"].includes(p.status) && o.status !== "cancelled";

  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: "/admin/payments", label: "Payments" }} title={`${humanize(p.method_code)} payment`}
        description={<>Order <Link className="underline underline-offset-4" href={`/admin/orders/${o.id}`}>{o.order_number}</Link> · {o.full_name} · {o.email}</>} />

      <Card className="mb-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-stone">Amount due</dt><dd className="font-serif text-3xl"><Money cents={p.amount_cents} currency={p.currency} /></dd></div>
          <div><dt className="text-stone">Status</dt><dd className="mt-2"><StatusBadge status={p.status} /></dd></div>
          <div><dt className="text-stone">Reference given by the customer</dt><dd className="font-medium">{p.customer_reference ?? "— not submitted yet"}{p.customer_reference_at && <span className="block text-xs font-normal text-stone">{fmtDateTime(p.customer_reference_at)}</span>}</dd></div>
          <div><dt className="text-stone">Order reference to look for</dt><dd className="font-medium">{o.order_number}</dd></div>
          <div><dt className="text-stone">Order placed</dt><dd>{fmtDateTime(o.created_at)}</dd></div>
          <div><dt className="text-stone">Reserved until</dt><dd>{fmtDateTime(o.reservation_expires_at)}</dd></div>
          {p.verified_at && <div className="sm:col-span-2"><dt className="text-stone">Verified</dt><dd>{fmtDateTime(p.verified_at)} by {p.verified_by_label} · received {(p.received_amount_cents / 100).toFixed(2)} {p.received_currency} · ref {p.provider_payment_id}{p.verification_note ? ` · ${p.verification_note}` : ""}</dd></div>}
          {p.failure_reason && <div className="sm:col-span-2"><dt className="text-stone">Last failure</dt><dd className="text-danger">{p.failure_reason}</dd></div>}
        </dl>
      </Card>

      {manual && open && (
        <>
          <Card title="Confirm received funds" className="mb-6">
            <Notice tone="warn">
              Only confirm after you have <strong>checked the transfer in {humanize(p.method_code)}&apos;s business / agent portal</strong> (or collected it) and the money is actually available to you.
              A screenshot, receipt photo or reference number from the customer is <strong>not</strong> proof of payment.
            </Notice>
            <ActionForm action={confirmTransfer} submitLabel="Confirm payment received" className="mt-5"
              confirm="Confirm that you have verified the received funds? The order will be marked paid and stock deducted.">
              <input type="hidden" name="paymentId" value={p.id} />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Amount received"><input name="receivedAmount" inputMode="decimal" defaultValue={centsToInput(p.amount_cents)} className={ui.input} /></Field>
                <Field label="Currency"><input name="receivedCurrency" defaultValue={p.currency} maxLength={3} className={ui.input} /></Field>
                <Field label="Transfer reference / MTCN"><input name="providerReference" defaultValue={p.customer_reference ?? ""} className={ui.input} /></Field>
              </div>
              <Field label="Note (optional)"><input name="note" className={ui.input} placeholder="e.g. Collected at agent, sender name matches" /></Field>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="fundsVerified" className={`${ui.checkbox} mt-0.5`} /> I checked the provider&apos;s portal and the funds have been received.</label>
            </ActionForm>
          </Card>
          <Card title="Funds not received">
            <ActionForm action={rejectPayment} submitLabel="Mark as not received" submitClassName={ui.btnDanger}>
              <input type="hidden" name="paymentId" value={p.id} />
              <input name="reason" className={ui.input} placeholder="e.g. No transfer found for this reference" />
              <p className="text-xs text-stone">The customer can still pay until the reservation ends; the order is then cancelled automatically.</p>
            </ActionForm>
          </Card>
        </>
      )}
      {!manual && open && <Notice>Card payments are confirmed only by the bank&apos;s signed server notification. They cannot be confirmed manually.</Notice>}
    </div>
  );
}
