"use client";
import Link from "next/link";
import { Fragment, useState } from "react";
import clsx from "clsx";
import { adjustStock } from "@/app/admin/(panel)/inventory/actions";
import { ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

export interface StockRow {
  variantId: string; productId: string; productName: string; productStatus: string; sku: string; size: string; color: string;
  colorHex: string | null; active: boolean; onHand: number; reserved: number; available: number; sold: number; returned: number;
  damaged: number; bin: string | null; low: boolean;
}

const MODES = [
  { v: "receive", label: "Receive new pieces", qty: "Pieces received", hint: "Adds to stock." },
  { v: "count", label: "Set counted quantity", qty: "Pieces counted on the rail", hint: "Replaces the stock with what you counted; the difference is logged." },
  { v: "adjust", label: "Correct (+ / −)", qty: "Change, e.g. -1 or 2", hint: "A note is required." },
  { v: "damaged", label: "Mark damaged", qty: "Damaged pieces", hint: "Removes from sellable stock and counts as damaged. A note is required." },
  { v: "bin", label: "Change studio location", qty: "", hint: "Where the pieces hang or are stored." },
];

export function StockTable({ rows }: { rows: StockRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [mode, setMode] = useState("receive");
  const m = MODES.find((x) => x.v === mode)!;
  return (
    <div className="overflow-x-auto rounded-sm border border-line bg-white">
      <table className={ui.table}>
        <thead>
          <tr>
            <th className={ui.th}>Dress / option</th><th className={ui.th}>Location</th>
            <th className={clsx(ui.th, "text-right")}>On hand</th><th className={clsx(ui.th, "text-right")}>Reserved</th>
            <th className={clsx(ui.th, "text-right")}>Available</th><th className={clsx(ui.th, "text-right")}>Sold</th>
            <th className={clsx(ui.th, "text-right")}>Returned</th><th className={clsx(ui.th, "text-right")}>Damaged</th><th className={ui.th} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={r.variantId}>
              <tr className={clsx(r.low && "bg-[#fbf3e3]/60", !r.active && "opacity-50")}>
                <td className={ui.td}>
                  <Link href={`/admin/products/${r.productId}`} className="font-medium hover:underline">{r.productName}</Link>
                  <div className="flex items-center gap-1.5 text-xs text-stone">
                    {r.colorHex && <span className="h-2.5 w-2.5 rounded-full border border-line" style={{ background: r.colorHex }} />}
                    {r.size} / {r.color} · <span className="font-mono">{r.sku}</span>
                    {r.productStatus !== "published" && <span className="text-mist">· {r.productStatus}</span>}
                  </div>
                </td>
                <td className={clsx(ui.td, "text-xs text-stone")}>{r.bin ?? "—"}</td>
                <td className={clsx(ui.td, "text-right tabular-nums")}>{r.onHand}</td>
                <td className={clsx(ui.td, "text-right tabular-nums text-stone")}>{r.reserved || "—"}</td>
                <td className={clsx(ui.td, "text-right font-medium tabular-nums", r.available <= 0 ? "text-danger" : r.low && "text-gold-deep")}>{r.available}</td>
                <td className={clsx(ui.td, "text-right tabular-nums text-stone")}>{r.sold}</td>
                <td className={clsx(ui.td, "text-right tabular-nums text-stone")}>{r.returned || "—"}</td>
                <td className={clsx(ui.td, "text-right tabular-nums text-stone")}>{r.damaged || "—"}</td>
                <td className={ui.td}>
                  <button type="button" onClick={() => setOpen(open === r.variantId ? null : r.variantId)} className={ui.btnSecondary}>{open === r.variantId ? "Close" : "Update"}</button>
                </td>
              </tr>
              {open === r.variantId && (
                <tr>
                  <td colSpan={9} className="border-b border-line bg-porcelain/60 px-3 py-4">
                    <ActionForm action={adjustStock} onResult={(res) => res?.ok && setOpen(null)} className="flex flex-wrap items-end gap-3">
                      {(state) => (
                        <>
                          <input type="hidden" name="variant_id" value={r.variantId} />
                          <label className="block">
                            <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">What happened?</span>
                            <select name="mode" value={mode} onChange={(e) => setMode(e.target.value)} className={clsx(ui.select, "w-56")}>
                              {MODES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                            </select>
                          </label>
                          {mode !== "bin" ? (
                            <label className="block">
                              <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">{m.qty}</span>
                              <input name="quantity" type="number" required defaultValue={mode === "count" ? r.onHand : undefined} className={clsx(ui.input, "w-32")} />
                            </label>
                          ) : (
                            <label className="block">
                              <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">Location</span>
                              <input name="bin_location" defaultValue={r.bin ?? ""} placeholder="e.g. Rail B / Box 4" className={clsx(ui.input, "w-48")} />
                            </label>
                          )}
                          {mode !== "bin" && (
                            <label className="block flex-1">
                              <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">Note</span>
                              <input name="note" placeholder="e.g. New delivery from seamstress" className={clsx(ui.input, "min-w-56")} />
                            </label>
                          )}
                          <Submit>Save</Submit>
                          <p className="basis-full text-xs text-stone">{m.hint} Every change is recorded with your name in the stock history.</p>
                          <Result state={state} className="basis-full" />
                        </>
                      )}
                    </ActionForm>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
