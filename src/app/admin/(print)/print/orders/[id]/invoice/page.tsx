import { AddressLines, DocHeader, NotSet, SellerBlock, docTable, loadDocumentData } from "@/components/admin/documents/doc";
import { fmtDate, money2 } from "@/lib/admin/b-format";

export const metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { order: o, items, legal, store } = await loadDocumentData(id);
  const tb = (o.tax_breakdown ?? {}) as Record<string, unknown>;
  const includedVatEur = Number(tb.included_vat_eur_cents ?? 0);
  const includedVat = includedVatEur > 0 ? Math.round(includedVatEur * Number(o.fx_rate || 1)) : 0;
  return (
    <article>
      <DocHeader title="Invoice" meta={<>
        <div>No. {o.invoice_number ?? <NotSet label="Invoice number (issued when payment is confirmed)" />}</div>
        <div>Date {fmtDate(o.paid_at ?? o.created_at)}</div>
        <div>Order {o.order_number}</div>
      </>} />
      <div className="mb-10 grid grid-cols-3 gap-6">
        <div><div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-stone">Seller</div><SellerBlock legal={legal} store={store} /></div>
        <AddressLines a={o.billing_address ?? o.shipping_address} title="Bill to" />
        <AddressLines a={o.shipping_address} title="Ship to" />
      </div>
      <table className={docTable.table}>
        <thead><tr>
          <th className={docTable.th}>Description</th><th className={docTable.th}>SKU</th>
          <th className={`${docTable.th} text-right`}>Qty</th><th className={`${docTable.th} text-right`}>Unit price</th><th className={`${docTable.th} text-right`}>Amount</th>
        </tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id}>
              <td className={docTable.td}>{i.product_name}<div className="text-stone">Size {i.size} · {i.color}{i.fulfilment_type === "made_to_order" ? " · made to order" : ""}</div></td>
              <td className={docTable.td}>{i.sku}</td>
              <td className={`${docTable.td} text-right`}>{i.quantity}</td>
              <td className={`${docTable.td} text-right`}>{money2(i.unit_price_cents, o.currency)}</td>
              <td className={`${docTable.td} text-right`}>{money2(i.line_total_cents, o.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto mt-6 w-72 space-y-1 text-[12px]">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{money2(o.subtotal_cents, o.currency)}</dd></div>
        {o.discount_cents > 0 && <div className="flex justify-between"><dt>Discount{o.discount_code ? ` (${o.discount_code})` : ""}</dt><dd>−{money2(o.discount_cents, o.currency)}</dd></div>}
        <div className="flex justify-between"><dt>Shipping</dt><dd>{money2(o.shipping_cents, o.currency)}</dd></div>
        {o.tax_cents > 0 && <div className="flex justify-between"><dt>VAT{tb.vat_rate != null ? ` ${String(tb.vat_rate)}%` : ""}{tb.treatment === "ioss" ? " (IOSS)" : ""}</dt><dd>{money2(o.tax_cents, o.currency)}</dd></div>}
        {o.duties_cents > 0 && <div className="flex justify-between"><dt>Import duties</dt><dd>{money2(o.duties_cents, o.currency)}</dd></div>}
        <div className="flex justify-between border-t border-ink pt-2 text-[14px] font-medium"><dt>Total</dt><dd>{money2(o.total_cents, o.currency)}</dd></div>
        {includedVat > 0 && <div className="flex justify-between text-stone"><dt>incl. VAT {String(tb.vat_rate ?? "")}%</dt><dd>{money2(includedVat, o.currency)}</dd></div>}
        {o.refunded_cents > 0 && <div className="flex justify-between text-stone"><dt>Refunded (see credit notes)</dt><dd>−{money2(o.refunded_cents, o.currency)}</dd></div>}
      </dl>
      <div className="mt-10 space-y-1 border-t border-line pt-4 text-[11px] text-stone">
        <p>Payment: {o.payment_method.replace(/_/g, " ")} · status {o.payment_status.replace(/_/g, " ")}. Delivery terms: {o.incoterm}.</p>
        {tb.treatment === "dap" && <p>Export from Kosovo (DAP). Import VAT, duties and fees in the destination country are payable by the recipient.</p>}
        {tb.treatment === "ioss" && <p>EU import VAT collected under the Import One-Stop Shop (IOSS).</p>}
        {tb.treatment === "not_configured" && <p className="not-set text-danger">[Tax treatment not configured — review Settings › Tax & customs before issuing invoices.]</p>}
        {legal.bank_details && <p className="whitespace-pre-line">{legal.bank_details}</p>}
      </div>
    </article>
  );
}
