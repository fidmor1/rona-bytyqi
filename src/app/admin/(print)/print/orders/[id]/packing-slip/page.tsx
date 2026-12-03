import { AddressLines, DocHeader, docTable, loadDocumentData } from "@/components/admin/documents/doc";
import { fmtDate } from "@/lib/admin/b-format";

export const metadata = { title: "Packing slip" };

export default async function PackingSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { order: o, items, shipment } = await loadDocumentData(id);
  return (
    <article>
      <DocHeader title="Packing slip" meta={<>
        <div>Order {o.order_number}</div>
        <div>Date {fmtDate(new Date().toISOString())}</div>
        <div>{o.shipping_method_name ?? ""}</div>
        {shipment && <div>{shipment.carrier.toUpperCase()} {shipment.tracking_number}</div>}
      </>} />
      <div className="mb-8 grid grid-cols-2 gap-6">
        <AddressLines a={o.shipping_address} title="Deliver to" />
        <div className="text-[12px]">
          <div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-stone">Contact</div>
          <div>{o.email}</div><div>{o.phone}</div>
        </div>
      </div>
      <table className={docTable.table}>
        <thead><tr>
          <th className={`${docTable.th} w-10`}>✓</th><th className={docTable.th}>Item</th><th className={docTable.th}>SKU</th>
          <th className={docTable.th}>Size</th><th className={docTable.th}>Colour</th><th className={`${docTable.th} text-right`}>Qty</th>
        </tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id}>
              <td className={docTable.td}><span className="inline-block h-4 w-4 border border-ink" /></td>
              <td className={docTable.td}>
                {i.product_name}
                {i.fulfilment_type === "made_to_order" && <div className="text-stone">Made to order</div>}
                {i.custom_measurements && Object.keys(i.custom_measurements).length > 0 && (
                  <div className="text-stone">Custom: {Object.entries(i.custom_measurements as Record<string, string>).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ")}</div>
                )}
              </td>
              <td className={docTable.td}>{i.sku}</td>
              <td className={docTable.td}>{i.size}</td>
              <td className={docTable.td}>{i.color}</td>
              <td className={`${docTable.td} text-right`}>{i.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {o.customer_note && <div className="mt-6 border border-line p-3 text-[12px]"><strong>Customer note:</strong> {o.customer_note}</div>}
      <p className="mt-12 text-center font-serif text-lg italic text-stone">Thank you for choosing RONA BYTYQI.</p>
    </article>
  );
}
