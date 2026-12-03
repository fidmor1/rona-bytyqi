"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { createProduct, publishProduct, uploadProductImage } from "@/app/admin/(panel)/products/actions";
import { Card, Field, Notice, ui } from "@/components/admin/ui";
import { EuroInput } from "@/components/admin/products/form-kit";
import { PhotoDropzone, type PendingPhoto } from "@/components/admin/products/photo-dropzone";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const PRESET_COLOURS = [
  { name: "Black", hex: "#1b1916" }, { name: "Ivory", hex: "#f4efe6" }, { name: "Champagne", hex: "#e8d6b5" },
  { name: "Gold", hex: "#b08d57" }, { name: "Nude", hex: "#d6bba4" }, { name: "Blush", hex: "#e9c9c0" },
  { name: "Red", hex: "#8e1f22" }, { name: "Emerald", hex: "#1f5a45" }, { name: "Navy", hex: "#1d2640" }, { name: "Silver", hex: "#c4c4c4" },
];

type Colour = { name: string; hex: string };

export function NewProductForm({ categories }: { categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [type, setType] = useState<"ready_to_ship" | "made_to_order">("ready_to_ship");
  const [sizes, setSizes] = useState<string[]>(["S", "M", "L"]);
  const [customSize, setCustomSize] = useState("");
  const [colours, setColours] = useState<Colour[]>([]);
  const [newColour, setNewColour] = useState<Colour>({ name: "", hex: "#b08d57" });
  const [stock, setStock] = useState<Record<string, number>>({});
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const combos = useMemo(() => sizes.flatMap((s) => colours.map((c) => ({ size: s, color: c.name }))), [sizes, colours]);

  const toggleSize = (s: string) => setSizes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s].sort((a, b) => order(a) - order(b))));
  const order = (s: string) => { const i = SIZES.indexOf(s); return i === -1 ? 100 : i; };
  const addColour = (c: Colour) => {
    const name = c.name.trim();
    if (!name || colours.some((x) => x.name.toLowerCase() === name.toLowerCase())) return;
    setColours((cur) => [...cur, { name, hex: c.hex }]);
    setNewColour({ name: "", hex: c.hex });
  };

  async function submit(e: React.FormEvent<HTMLFormElement>, publish: boolean) {
    e.preventDefault();
    setError(null);
    setWarnings([]);
    const form = new FormData(e.currentTarget);
    if (colours.length === 0) return setError("Add at least one colour (e.g. Black).");
    if (sizes.length === 0) return setError("Choose at least one size.");
    form.set("fulfilment_type", type);
    form.set("sizes", JSON.stringify(sizes));
    form.set("colors", JSON.stringify(colours));
    form.set("stock", JSON.stringify(type === "ready_to_ship" ? stock : {}));
    setBusy("Saving dress…");
    const created = await createProduct(form);
    if (!created.ok || !created.data) {
      setBusy(null);
      return setError(created.error ?? "Could not save.");
    }
    const id = created.data.id;
    const problems: string[] = [];
    for (let i = 0; i < photos.length; i++) {
      setBusy(`Uploading photo ${i + 1} of ${photos.length}…`);
      const fd = new FormData();
      fd.set("product_id", id);
      fd.set("file", photos[i].file);
      if (photos[i].color) fd.set("color", photos[i].color!);
      const r = await uploadProductImage(fd);
      if (!r.ok) problems.push(r.error ?? photos[i].file.name);
    }
    if (publish) {
      setBusy("Publishing…");
      const p = await publishProduct(id);
      if (!p.ok) problems.push(p.error ?? "Could not publish.");
    }
    if (problems.length) {
      setWarnings(problems);
      setBusy(null);
      setTimeout(() => router.push(`/admin/products/${id}?created=1`), 2500);
      return;
    }
    router.push(`/admin/products/${id}?created=1`);
  }

  return (
    <form onSubmit={(e) => submit(e, (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "publish")} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        <Card title="1 · The dress">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name (English) *"><input name="name_en" required maxLength={140} placeholder="e.g. Aurora Silk Gown" className={ui.input} autoFocus /></Field>
            <Field label="Name (Albanian)" hint="Optional — English is used if empty."><input name="name_sq" maxLength={140} className={ui.input} /></Field>
            <Field label="Price (EUR) *"><EuroInput name="price" required placeholder="890" /></Field>
            <Field label="Sale price (EUR)" hint="Leave empty if not discounted."><EuroInput name="sale_price" /></Field>
            <Field label="Category" className="sm:col-span-2">
              <select name="category_id" className={ui.select} defaultValue={categories[0]?.id ?? ""}>
                <option value="">— No category —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Short description (English)" className="sm:col-span-2"><textarea name="description_en" rows={3} className={ui.textarea} placeholder="Optional — you can write this later." /></Field>
          </div>
        </Card>

        <Card title="2 · How is it sold?">
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ["ready_to_ship", "Ready to ship", "Already made and in the studio. Sold from stock; shows “Ready to ship”."],
              ["made_to_order", "Made to order", "Made after the order. Availability follows your weekly production capacity."],
            ] as const).map(([v, t, d]) => (
              <button type="button" key={v} onClick={() => setType(v)}
                className={clsx("rounded-sm border p-4 text-left transition-colors", type === v ? "border-ink bg-ink text-ivory" : "border-line bg-white hover:border-ink")}>
                <span className="block font-serif text-xl">{t}</span>
                <span className={clsx("mt-1 block text-xs", type === v ? "text-ivory/80" : "text-stone")}>{d}</span>
              </button>
            ))}
          </div>
          {type === "ready_to_ship" ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Dispatch after payment — from (working days)" hint="Leave empty to use the store default."><input name="dispatch_days_min" type="number" min={0} className={ui.input} /></Field>
              <Field label="Dispatch — to (working days)"><input name="dispatch_days_max" type="number" min={0} className={ui.input} /></Field>
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <Field label="Production — from (working days)"><input name="production_days_min" type="number" min={0} placeholder="10" className={ui.input} /></Field>
              <Field label="Production — to (working days) *"><input name="production_days_max" type="number" min={1} required placeholder="15" className={ui.input} /></Field>
              <Field label="Capacity units per piece" hint="1 = a normal dress. Use 2+ for complex gowns."><input name="production_units" type="number" min={1} defaultValue={1} className={ui.input} /></Field>
              <label className="flex items-center gap-2 text-sm sm:col-span-3">
                <input type="checkbox" name="allows_custom_measurements" className={ui.checkbox} /> Customer may send custom measurements
              </label>
            </div>
          )}
        </Card>

        <Card title="3 · Sizes and colours">
          <span className="mb-2 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Sizes</span>
          <div className="flex flex-wrap gap-2">
            {[...new Set([...SIZES, ...sizes])].map((s) => (
              <button type="button" key={s} onClick={() => toggleSize(s)}
                className={clsx("h-10 min-w-12 rounded-sm border px-3 text-sm transition-colors", sizes.includes(s) ? "border-ink bg-ink text-ivory" : "border-line bg-white hover:border-ink")}>
                {s}
              </button>
            ))}
            <div className="flex">
              <input value={customSize} onChange={(e) => setCustomSize(e.target.value)} placeholder="Other (e.g. 38)"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (customSize.trim()) { setSizes((c) => [...new Set([...c, customSize.trim()])]); setCustomSize(""); } } }}
                className={clsx(ui.input, "h-10 w-36")} />
              <button type="button" className={clsx(ui.btnSecondary, "ml-1")} onClick={() => { if (customSize.trim()) { setSizes((c) => [...new Set([...c, customSize.trim()])]); setCustomSize(""); } }}>Add</button>
            </div>
          </div>

          <span className="mb-2 mt-6 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Colours</span>
          <div className="flex flex-wrap gap-2">
            {colours.map((c) => (
              <span key={c.name} className="inline-flex h-10 items-center gap-2 rounded-sm border border-ink bg-white pl-2 pr-1 text-sm">
                <span className="h-5 w-5 rounded-full border border-line" style={{ background: c.hex }} />{c.name}
                <button type="button" aria-label={`Remove ${c.name}`} onClick={() => setColours((cur) => cur.filter((x) => x.name !== c.name))} className="px-2 text-stone hover:text-danger">×</button>
              </span>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input type="color" value={newColour.hex} onChange={(e) => setNewColour((c) => ({ ...c, hex: e.target.value }))} className="h-10 w-12 cursor-pointer rounded-sm border border-line bg-white" aria-label="Colour swatch" />
            <input value={newColour.name} onChange={(e) => setNewColour((c) => ({ ...c, name: e.target.value }))} placeholder="Colour name"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addColour(newColour); } }} className={clsx(ui.input, "h-10 w-44")} />
            <button type="button" onClick={() => addColour(newColour)} className={ui.btnSecondary}>Add colour</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {PRESET_COLOURS.filter((p) => !colours.some((c) => c.name === p.name)).map((p) => (
              <button type="button" key={p.name} onClick={() => addColour(p)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs hover:border-ink">
                <span className="h-3 w-3 rounded-full border border-line" style={{ background: p.hex }} />{p.name}
              </button>
            ))}
          </div>

          {type === "ready_to_ship" && combos.length > 0 && (
            <div className="mt-6">
              <span className="mb-2 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Pieces in the studio now</span>
              <div className="overflow-x-auto">
                <table className="text-sm">
                  <thead><tr><th className="pr-3 text-left font-normal text-stone" />{sizes.map((s) => <th key={s} className="px-1 pb-1 font-medium">{s}</th>)}</tr></thead>
                  <tbody>
                    {colours.map((c) => (
                      <tr key={c.name}>
                        <td className="whitespace-nowrap pr-3 text-charcoal">{c.name}</td>
                        {sizes.map((s) => (
                          <td key={s} className="p-1">
                            <input type="number" min={0} max={9999} aria-label={`${c.name} ${s} stock`} value={stock[`${s}|${c.name}`] ?? ""}
                              onChange={(e) => setStock((st) => ({ ...st, [`${s}|${c.name}`]: Math.max(0, Number(e.target.value) || 0) }))}
                              placeholder="0" className={clsx(ui.input, "w-16 text-center tabular-nums")} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="mt-4 text-xs text-stone">{combos.length} option{combos.length === 1 ? "" : "s"} will be created, each with its own SKU.</p>
        </Card>
      </div>

      <div className="space-y-6">
        <Card title="4 · Photos">
          <PhotoDropzone photos={photos} onChange={setPhotos} colours={colours.map((c) => c.name)} />
        </Card>
        <Card>
          <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" name="is_new_arrival" defaultChecked className={ui.checkbox} /> Show in New Arrivals</label>
          {error && <div className="mb-3"><Notice tone="danger">{error}</Notice></div>}
          {warnings.length > 0 && <div className="mb-3"><Notice tone="warn">Saved, with some issues: {warnings.join(" · ")}. Opening the dress…</Notice></div>}
          <div className="grid gap-2">
            <button type="submit" value="publish" disabled={!!busy} className={clsx(ui.btnGold, "h-12 w-full")}>{busy ?? "Save & publish"}</button>
            <button type="submit" value="draft" disabled={!!busy} className={clsx(ui.btnSecondary, "w-full")}>Save as draft</button>
          </div>
          <p className="mt-3 text-xs text-stone">Drafts are not visible in the shop.</p>
        </Card>
      </div>
    </form>
  );
}
