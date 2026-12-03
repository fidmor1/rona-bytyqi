import { notFound } from "next/navigation";
import { AddressLines, DocHeader, SellerBlock, loadDocumentData } from "@/components/admin/documents/doc";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { fmtDate, money2 } from "@/lib/admin/b-format";

export const metadata = { title: "Credit note" };

export default async function CreditNotePage({ params }: { params: Promise<{ id: string; refundId: string }> }) {
  await requireAdmin("payments");
  const { id, refundId } = await params;
  const { order: o, legal, store } = await loadDocumentData(id);
  const db = await createClient();
  const { data: r } = await db.from("refunds").select("*").eq("id", refundId).eq("order_id", id).maybeSingle();
  if (!r || r.status !== "succeeded") notFound();
  return (
    <article>
      <DocHeader title="Credit note" meta={<>
        <div>No. {r.credit_note_number}</div>
        <div>Date {fmtDate(r.completed_at ?? r.created_at)}</div>
        <div>Original invoice {o.invoice_number ?? o.order_number}</div>
      </>} />
      <div className="mb-10 grid grid-cols-2 gap-6">
        <div><div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-stone">Issued by</div><SellerBlock legal={legal} store={store} /></div>
        <AddressLines a={o.billing_address ?? o.shipping_address} title="Customer" />
      </div>
      <table className="w-full border-collapse text-[12px]">
        <tbody>
          <tr><td className="border-b border-line py-2">Order</td><td className="border-b border-line py-2 text-right">{o.order_number}</td></tr>
          <tr><td className="border-b border-line py-2">Reason</td><td className="border-b border-line py-2 text-right">{r.reason}</td></tr>
          <tr><td className="border-b border-line py-2">Refund method</td><td className="border-b border-line py-2 text-right">{r.method === "provider" ? "Refund to original card" : "Manual transfer"}{r.external_reference ? ` · ref. ${r.external_reference}` : ""}</td></tr>
          <tr><td className="py-3 text-[14px] font-medium">Amount credited</td><td className="py-3 text-right text-[14px] font-medium">−{money2(r.amount_cents, r.currency)}</td></tr>
        </tbody>
      </table>
      <p className="mt-10 text-[11px] text-stone">This credit note reduces the amount of the original invoice by the amount stated above.</p>
    </article>
  );
}
