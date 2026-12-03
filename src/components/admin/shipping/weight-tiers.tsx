"use client";
import { useState } from "react";
import { ui } from "@/components/admin/ui";

interface Tier { max_kg: string; price: string }

/** Edits weight-based prices; serialised to a hidden JSON field "weightTiers". */
export function WeightTiersEditor({ initial }: { initial: { max_grams: number; price_cents: number }[] }) {
  const [rows, setRows] = useState<Tier[]>(
    initial.map((t) => ({ max_kg: String(t.max_grams / 1000), price: (t.price_cents / 100).toFixed(2) })),
  );
  const update = (i: number, k: keyof Tier, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div>
      <input type="hidden" name="weightTiers" value={JSON.stringify(rows)} />
      {rows.length === 0 && <p className="text-xs text-stone">No weight tiers — the flat price applies to every parcel.</p>}
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="text-stone">Up to</span>
            <input value={r.max_kg} onChange={(e) => update(i, "max_kg", e.target.value)} inputMode="decimal" className={`${ui.input} w-24`} aria-label="Maximum weight in kg" />
            <span className="text-stone">kg →</span>
            <input value={r.price} onChange={(e) => update(i, "price", e.target.value)} inputMode="decimal" className={`${ui.input} w-28`} aria-label="Price in EUR" />
            <span className="text-stone">EUR</span>
            <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-xs text-danger hover:underline">Remove</button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setRows([...rows, { max_kg: "", price: "" }])} className="mt-2 text-xs uppercase tracking-[0.12em] text-stone hover:text-ink">+ Add weight tier</button>
    </div>
  );
}
