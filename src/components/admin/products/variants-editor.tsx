"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import clsx from "clsx";
import { addVariants, deleteVariant, updateVariant } from "@/app/admin/(panel)/products/actions";
import { Card, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

interface V {
  id: string; sku: string; size: string; color: string; color_hex: string | null; price_override_cents: number | null;
  is_active: boolean; available: number; on_hand: number;
}

export function VariantsEditor({ productId, fulfilment, variants }: { productId: string; fulfilment: string; variants: V[] }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const rts = fulfilment === "ready_to_ship";
  return (
    <Card title={`Sizes & colours (${variants.length})`} actions={rts ? <Link href={`/admin/inventory?q=${encodeURIComponent(variants[0]?.sku.split("-").slice(0, -2).join("-") ?? "")}`} className="text-xs uppercase tracking-[0.12em] text-stone hover:text-ink">Manage stock →</Link> : undefined}>
      <div className="-mx-5 overflow-x-auto">
        <table className={ui.table}>
          <thead>
            <tr>
              <th className={ui.th}>Size</th><th className={ui.th}>Colour</th><th className={ui.th}>SKU</th>
              <th className={ui.th}>Own price (EUR)</th>{rts && <th className={clsx(ui.th, "text-right")}>Available</th>}
              <th className={ui.th}>Active</th><th className={ui.th} />
            </tr>
          </thead>
          <tbody>
            {variants.map((v) => (
              <tr key={v.id} className={clsx(!v.is_active && "opacity-60")}>
                <td colSpan={rts ? 7 : 6} className="p-0">
                  <ActionForm action={updateVariant} className="contents">
                    {(state) => (
                      <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-3 py-2">
                        <input type="hidden" name="id" value={v.id} /><input type="hidden" name="product_id" value={productId} />
                        <input name="size" defaultValue={v.size} aria-label="Size" className={clsx(ui.input, "w-16")} />
                        <span className="flex items-center gap-1">
                          <input type="color" name="color_hex" defaultValue={v.color_hex ?? "#b08d57"} aria-label="Swatch" className="h-9 w-9 cursor-pointer rounded-sm border border-line" />
                          <input name="color" defaultValue={v.color} aria-label="Colour" className={clsx(ui.input, "w-28")} />
                        </span>
                        <input name="sku" defaultValue={v.sku} aria-label="SKU" className={clsx(ui.input, "w-52 font-mono text-xs uppercase")} />
                        <input name="price_override" defaultValue={v.price_override_cents == null ? "" : (v.price_override_cents / 100).toFixed(2)} placeholder="Same as dress" aria-label="Own price" className={clsx(ui.input, "w-32")} />
                        {rts && <span className={clsx("w-20 text-right text-sm tabular-nums", v.available <= 0 && "text-danger")}>{v.available}</span>}
                        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="is_active" defaultChecked={v.is_active} className={ui.checkbox} /> Active</label>
                        <Submit variant="secondary" pendingLabel="…">Save</Submit>
                        <button type="button" disabled={pending} title="Remove" className="px-2 text-stone hover:text-danger"
                          onClick={() => window.confirm(`Remove ${v.size} / ${v.color}?`) && start(async () => { const r = await deleteVariant(v.id); setMsg(r.ok ? null : r.error ?? null); })}>×</button>
                        <Result state={state} className="basis-full" />
                      </div>
                    )}
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
      <ActionForm action={addVariants} resetOnSuccess className="mt-5 rounded-sm bg-porcelain/70 p-4">
        {(state) => (
          <>
            <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Add sizes in a colour</div>
            <input type="hidden" name="product_id" value={productId} />
            <div className="flex flex-wrap items-center gap-2">
              <input name="sizes" placeholder="Sizes, e.g. XS, S, M" required className={clsx(ui.input, "w-44")} />
              <input type="color" name="color_hex" defaultValue="#b08d57" aria-label="Swatch" className="h-10 w-10 cursor-pointer rounded-sm border border-line" />
              <input name="color" placeholder="Colour" required className={clsx(ui.input, "w-32")} />
              {rts && <input name="stock" type="number" min={0} placeholder="Stock each" className={clsx(ui.input, "w-28")} />}
              <Submit variant="secondary" pendingLabel="Adding…">Add</Submit>
            </div>
            <Result state={state} className="mt-2" />
          </>
        )}
      </ActionForm>
    </Card>
  );
}
