"use client";
import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { bulkProducts } from "@/app/admin/(panel)/products/actions";
import { Money, StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

export interface ProductRow {
  id: string; sku: string; slug: string; name: string; status: string; fulfilment: string;
  price: number; sale: number | null; category: string; thumb: string | null; variants: number; available: number;
  flags: { new: boolean; best: boolean; featured: boolean }; updated: string;
}

const OPS: { value: string; label: string; needs?: "category" | "percent" }[] = [
  { value: "publish", label: "Publish" },
  { value: "unpublish", label: "Unpublish (hide from shop)" },
  { value: "archive", label: "Archive" },
  { value: "draft", label: "Move to drafts" },
  { value: "set_category", label: "Set category…", needs: "category" },
  { value: "price_percent", label: "Change prices by %…", needs: "percent" },
  { value: "new_on", label: "Mark New Arrival" },
  { value: "new_off", label: "Remove New Arrival" },
  { value: "best_on", label: "Mark Bestseller" },
  { value: "best_off", label: "Remove Bestseller" },
  { value: "featured_on", label: "Feature on homepage" },
  { value: "featured_off", label: "Remove from homepage" },
  { value: "delete_drafts", label: "Delete (drafts only)" },
];

export function ProductTable({ rows, categories }: { rows: ProductRow[]; categories: { id: string; name: string }[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [op, setOp] = useState("publish");
  const all = selected.size === rows.length && rows.length > 0;
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const needs = OPS.find((o) => o.value === op)?.needs;

  return (
    <>
      {selected.size > 0 && (
        <ActionForm action={bulkProducts} onResult={(r) => r?.ok && setSelected(new Set())}
          confirm={op === "delete_drafts" ? "Delete the selected drafts permanently?" : undefined}
          className="sticky top-14 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-sm border border-ink bg-ivory p-3 shadow-sm lg:top-2">
          {(state) => (
            <>
              <input type="hidden" name="ids" value={JSON.stringify([...selected])} />
              <span className="text-sm font-medium">{selected.size} selected</span>
              <select name="op" value={op} onChange={(e) => setOp(e.target.value)} className={clsx(ui.select, "w-auto")}>
                {OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {needs === "category" && (
                <select name="value" className={clsx(ui.select, "w-auto")}>
                  <option value="">No category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
              {needs === "percent" && <input name="value" placeholder="e.g. 10 or -15" className={clsx(ui.input, "w-36")} />}
              <Submit pendingLabel="Applying…">Apply</Submit>
              <button type="button" onClick={() => setSelected(new Set())} className="text-xs uppercase tracking-[0.12em] text-stone">Clear</button>
              <Result state={state} className="basis-full" />
            </>
          )}
        </ActionForm>
      )}
      <div className="overflow-x-auto rounded-sm border border-line bg-white">
        <table className={ui.table}>
          <thead>
            <tr>
              <th className={clsx(ui.th, "w-10")}>
                <input type="checkbox" aria-label="Select all" className={ui.checkbox} checked={all}
                  onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} />
              </th>
              <th className={ui.th}>Dress</th>
              <th className={ui.th}>Status</th>
              <th className={ui.th}>Type</th>
              <th className={clsx(ui.th, "text-right")}>Price</th>
              <th className={clsx(ui.th, "text-right")}>Stock</th>
              <th className={ui.th}>Labels</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={clsx("transition-colors hover:bg-porcelain/60", selected.has(r.id) && "bg-champagne/30")}>
                <td className={ui.td}><input type="checkbox" aria-label={`Select ${r.name}`} className={ui.checkbox} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className={ui.td}>
                  <Link href={`/admin/products/${r.id}`} className="flex items-center gap-3">
                    {r.thumb
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r.thumb} alt="" className="h-14 w-11 shrink-0 bg-porcelain object-cover" loading="lazy" />
                      : <span className="silk h-14 w-11 shrink-0" />}
                    <span>
                      <span className="block font-medium hover:underline">{r.name}</span>
                      <span className="block text-xs text-stone">{r.sku}{r.category && ` · ${r.category}`}</span>
                    </span>
                  </Link>
                </td>
                <td className={ui.td}><StatusBadge status={r.status} /></td>
                <td className={ui.td}><StatusBadge status={r.fulfilment} label={r.fulfilment === "made_to_order" ? "Made to order" : "Ready to ship"} /></td>
                <td className={clsx(ui.td, "text-right")}>
                  {r.sale != null ? (
                    <><span className="text-danger"><Money cents={r.sale} /></span> <s className="text-xs text-mist"><Money cents={r.price} /></s></>
                  ) : <Money cents={r.price} />}
                </td>
                <td className={clsx(ui.td, "text-right text-xs")}>
                  {r.fulfilment === "made_to_order"
                    ? <span className="text-stone">{r.variants} options · by capacity</span>
                    : <span className={clsx(r.available <= 0 && "font-medium text-danger", r.available > 0 && r.available <= 2 && "text-gold-deep")}>
                        {r.available} available · {r.variants} options
                      </span>}
                </td>
                <td className={clsx(ui.td, "text-xs text-stone")}>
                  {[r.flags.new && "New", r.flags.best && "Bestseller", r.flags.featured && "Homepage"].filter(Boolean).join(" · ") || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
