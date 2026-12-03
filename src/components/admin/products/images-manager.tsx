"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { deleteImage, reorderImages, updateImage, uploadProductImage } from "@/app/admin/(panel)/products/actions";
import { Card, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";
import { PhotoDropzone, type PendingPhoto } from "@/components/admin/products/photo-dropzone";

interface Img { id: string; url: string; alt: Record<string, string>; color: string | null; width: number | null; height: number | null }

export function ImagesManager({ productId, images, colours }: { productId: string; images: Img[]; colours: string[] }) {
  const router = useRouter();
  const [items, setItems] = useState(images);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => { setItems(images); setDirty(false); }, [images]);

  const move = (from: string, to: string) => {
    const a = [...items];
    const i = a.findIndex((x) => x.id === from);
    const j = a.findIndex((x) => x.id === to);
    if (i < 0 || j < 0 || i === j) return;
    const [m] = a.splice(i, 1);
    a.splice(j, 0, m);
    setItems(a);
    setDirty(true);
  };

  async function upload() {
    const errs: string[] = [];
    for (let i = 0; i < pending.length; i++) {
      setStatus(`Uploading ${i + 1} of ${pending.length}…`);
      const fd = new FormData();
      fd.set("product_id", productId);
      fd.set("file", pending[i].file);
      if (pending[i].color) fd.set("color", pending[i].color!);
      const r = await uploadProductImage(fd);
      if (!r.ok) errs.push(r.error ?? pending[i].file.name);
    }
    pending.forEach((p) => URL.revokeObjectURL(p.url));
    setPending([]);
    setErrors(errs);
    setStatus(null);
    router.refresh();
  }

  return (
    <Card title={`Photos (${items.length})`}>
      {items.length === 0 && <p className="mb-4 text-sm text-stone">No photos yet. Dresses with several large photos sell better — front, back, detail and movement.</p>}
      <ul className="grid grid-cols-2 gap-3">
        {items.map((img, i) => (
          <li key={img.id} draggable onDragStart={() => setDragId(img.id)} onDragEnd={() => setDragId(null)}
            onDragOver={(e) => { e.preventDefault(); if (dragId) move(dragId, img.id); }}
            className={clsx("group relative cursor-move", dragId === img.id && "opacity-40")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.url} alt={img.alt.en ?? ""} className="aspect-[3/4] w-full bg-porcelain object-cover" loading="lazy" />
            {i === 0 && <span className="absolute left-1.5 top-1.5 bg-ink px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-ivory">Main</span>}
            {img.color && <span className="absolute bottom-1.5 left-1.5 bg-ivory/90 px-1.5 py-0.5 text-[10px]">{img.color}</span>}
            {img.width && img.width < 1200 && <span className="absolute bottom-1.5 right-1.5 bg-[#f6e7c8] px-1.5 py-0.5 text-[10px] text-gold-deep" title="Low resolution">Small</span>}
            <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
              <button type="button" onClick={() => setEditing(editing === img.id ? null : img.id)} className="h-7 rounded-full bg-ivory/95 px-2.5 text-[11px] shadow">Edit</button>
              <button type="button" aria-label="Delete photo" disabled={busy} onClick={() => window.confirm("Delete this photo?") && start(async () => {
                const r = await deleteImage(img.id);
                if (!r.ok) setErrors([r.error ?? "Could not delete."]);
                router.refresh();
              })} className="h-7 w-7 rounded-full bg-ivory/95 text-sm shadow">×</button>
            </div>
            {editing === img.id && (
              <ActionForm action={updateImage} onResult={(r) => { if (r?.ok) { setEditing(null); router.refresh(); } }} className="mt-2 space-y-2 rounded-sm border border-line bg-white p-2">
                {(state) => (
                  <>
                    <input type="hidden" name="id" value={img.id} /><input type="hidden" name="product_id" value={productId} />
                    <input name="alt_en" defaultValue={img.alt.en ?? ""} placeholder="Description (EN)" className={clsx(ui.input, "text-xs")} />
                    <input name="alt_sq" defaultValue={img.alt.sq ?? ""} placeholder="Përshkrimi (SQ)" className={clsx(ui.input, "text-xs")} />
                    <select name="color" defaultValue={img.color ?? ""} className={clsx(ui.select, "text-xs")}>
                      <option value="">All colours</option>
                      {colours.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <Submit variant="secondary" className="w-full">Save</Submit>
                    <Result state={state} />
                  </>
                )}
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      {dirty && (
        <button type="button" disabled={busy} onClick={() => start(async () => {
          const r = await reorderImages(productId, items.map((i) => i.id));
          if (r.ok) setDirty(false); else setErrors([r.error ?? "Could not save order."]);
        })} className={clsx(ui.btnPrimary, "mt-3 w-full")}>{busy ? "Saving…" : "Save photo order"}</button>
      )}
      <div className="mt-5">
        <PhotoDropzone photos={pending} onChange={setPending} colours={colours} />
        {pending.length > 0 && (
          <button type="button" disabled={!!status} onClick={upload} className={clsx(ui.btnGold, "mt-3 w-full")}>
            {status ?? `Upload ${pending.length} photo${pending.length === 1 ? "" : "s"}`}
          </button>
        )}
        {errors.length > 0 && <ul className="mt-2 space-y-1 text-sm text-danger">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      </div>
    </Card>
  );
}
