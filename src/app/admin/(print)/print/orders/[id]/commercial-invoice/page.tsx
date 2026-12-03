import { AddressLines, DocHeader, NotSet, SellerBlock, docTable, loadDocumentData } from "@/components/admin/documents/doc";
import { countryName, fmtDate, money2 } from "@/lib/admin/b-format";

export const metadata = { title: "Commercial invoice" };

export default async function CommercialInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { order: o, items, legal, store, shipment } = await loadDocumentData(id);
  const goods = o.subtotal_cents - o.discount_cents;
  const subtotalRaw = Math.max(1, o.subtotal_cents);
  const missingCustoms = items.some((i) => !i.hs_code || !i.country_of_origin || !i.weight_grams);
  const totalWeight = items.reduce((s, i) => s + (i.weight_grams ?? 0) * i.quantity, 0);
  return (
    <article>
      <DocHeader title="Commercial invoice" meta={<>
        <div>No. {o.invoice_number ?? o.order_number}</div>
        <div>Date {fmtDate(o.shipped_at ?? new Date().toISOString())}</div>
        <div>Order {o.order_number}</div>
        {shipment && <div>{shipment.carrier.toUpperCase()} {shipment.tracking_number}</div>}
      </>} />
      {missingCustoms && (
        <div className="not-set no-print mb-6 border border-danger/40 bg-[#fbecea] p-3 text-[12px] text-danger">
          Some products are missing an HS code, country of origin or weight. Complete them on the product page before shipping — customs may reject the parcel.
        </div>
      )}
      <div className="mb-8 grid grid-cols-2 gap-6">
        <div><div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-stone">Exporter / shipper</div><SellerBlock legal={legal} store={store} showEori /></div>
        <AddressLines a={o.shipping_address} title="Consignee / importer" />
      </div>
      <div className="mb-6 grid grid-cols-4 gap-4 text-[12px]">
        <div><div className="text-[10px] uppercase tracking-[0.18em] text-stone">Country of export</div>Kosovo (XK)</div>
        <div><div className="text-[10px] uppercase tracking-[0.18em] text-stone">Destination</div>{countryName(o.shipping_address?.country)}</div>
        <div><div className="text-[10px] uppercase tracking-[0.18em] text-stone">Incoterm</div>{o.incoterm}</div>
        <div><div className="text-[10px] uppercase tracking-[0.18em] text-stone">Reason for export</div>Sale</div>
      </div>
      <table className={docTable.table}>
        <thead><tr>
          <th className={docTable.th}>Description of goods</th><th className={docTable.th}>HS code</th><th className={docTable.th}>Origin</th>
          <th className={`${docTable.th} text-right`}>Qty</th><th className={`${docTable.th} text-right`}>Net wt (g)</th>
          <th className={`${docTable.th} text-right`}>Unit value</th><th className={`${docTable.th} text-right`}>Total value</th>
        </tr></thead>
        <tbody>
          {items.map((i) => {
            const lineAfterDiscount = Math.round(i.line_total_cents - (o.discount_cents * i.line_total_cents) / subtotalRaw);
            return (
              <tr key={i.id}>
                <td className={docTable.td}>{i.product_name} — women&apos;s dress<div className="text-stone">SKU {i.sku} · size {i.size} · {i.color}</div></td>
                <td className={docTable.td}>{i.hs_code ?? <NotSet label="HS code" />}</td>
                <td className={docTable.td}>{i.country_of_origin ?? <NotSet label="Origin" />}</td>
                <td className={`${docTable.td} text-right`}>{i.quantity}</td>
                <td className={`${docTable.td} text-right`}>{i.weight_grams ? i.weight_grams * i.quantity : <NotSet label="Weight" />}</td>
                <td className={`${docTable.td} text-right`}>{money2(Math.round(lineAfterDiscount / i.quantity), o.currency)}</td>
                <td className={`${docTable.td} text-right`}>{money2(lineAfterDiscount, o.currency)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="ml-auto mt-6 w-80 space-y-1 text-[12px]">
        <div className="flex justify-between"><dt>Total value of goods</dt><dd>{money2(goods, o.currency)}</dd></div>
        <div className="flex justify-between"><dt>Freight</dt><dd>{money2(o.shipping_cents, o.currency)}</dd></div>
        {(o.tax_cents > 0 || o.duties_cents > 0) && <div className="flex justify-between"><dt>Import taxes/duties prepaid</dt><dd>{money2(o.tax_cents + o.duties_cents, o.currency)}</dd></div>}
        <div className="flex justify-between border-t border-ink pt-2 font-medium"><dt>Invoice total ({o.currency})</dt><dd>{money2(o.total_cents, o.currency)}</dd></div>
        <div className="flex justify-between text-stone"><dt>Total net weight</dt><dd>{totalWeight ? `${(totalWeight / 1000).toFixed(2)} kg` : "—"}</dd></div>
        {shipment?.weight_grams && <div className="flex justify-between text-stone"><dt>Gross weight (parcel)</dt><dd>{(shipment.weight_grams / 1000).toFixed(2)} kg</dd></div>}
        <div className="flex justify-between text-stone"><dt>Packages</dt><dd>1</dd></div>
      </dl>
      {o.tax_breakdown?.treatment === "ioss" && <p className="mt-6 text-[12px]">IOSS VAT identification number: {(o.tax_breakdown?.ioss_number as string) ?? <NotSet label="IOSS number" />}</p>}
      <div className="mt-12 text-[12px] leading-relaxed">
        <p>I declare that the information on this invoice is true and correct and that the contents of this shipment are as stated above.</p>
        <p className="mt-2 text-stone">Preferential origin is not claimed unless a valid origin declaration is added separately.</p>
        <div className="mt-12 grid grid-cols-2 gap-10">
          <div className="border-t border-ink pt-2">Signature</div>
          <div className="border-t border-ink pt-2">Name, position, date</div>
        </div>
      </div>
    </article>
  );
}
