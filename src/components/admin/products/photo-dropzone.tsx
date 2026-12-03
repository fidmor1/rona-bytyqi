"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ui } from "@/components/admin/ui";

export interface PendingPhoto {
  id: string;
  file: File;
  url: string;
  color?: string | null;
}

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif";
const MAX = 25 * 1024 * 1024;

/** Drag & drop / tap-to-choose photo picker with previews and drag reordering (before upload). */
export function PhotoDropzone({ photos, onChange, colours = [] }: { photos: PendingPhoto[]; onChange: (p: PendingPhoto[]) => void; colours?: string[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [rejected, setRejected] = useState<string[]>([]);
  const latest = useRef(photos);
  latest.current = photos;
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const add = (files: FileList | File[]) => {
    const bad: string[] = [];
    const next = [...photos];
    for (const f of Array.from(files)) {
      if (f.size > MAX) { bad.push(`${f.name} (over 25 MB)`); continue; }
      if (f.type && !f.type.startsWith("image/")) { bad.push(`${f.name} (not an image)`); continue; }
      next.push({ id: `${f.name}-${f.size}-${Math.random()}`, file: f, url: URL.createObjectURL(f) });
    }
    setRejected(bad);
    onChange(next);
  };
  const move = (from: string, to: string) => {
    const a = [...photos];
    const i = a.findIndex((p) => p.id === from);
    const j = a.findIndex((p) => p.id === to);
    if (i < 0 || j < 0) return;
    const [m] = a.splice(i, 1);
    a.splice(j, 0, m);
    onChange(a);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); if (!dragId) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!dragId && e.dataTransfer.files.length) add(e.dataTransfer.files); }}
        className={clsx("flex cursor-pointer flex-col items-center justify-center rounded-sm border border-dashed px-4 py-8 text-center transition-colors",
          over ? "border-gold bg-champagne/40" : "border-line bg-porcelain/50 hover:border-ink")}
      >
        <span className="font-serif text-xl">Drop photos here</span>
        <span className="mt-1 text-xs text-stone">or tap to choose · several at once · JPEG, PNG, WebP, HEIC · up to 25 MB each</span>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      </div>
      {rejected.length > 0 && <p className="mt-2 text-xs text-danger">Skipped: {rejected.join(", ")}</p>}
      {photos.length > 0 && (
        <>
          <p className="mt-3 text-xs text-stone">Drag to reorder. The first photo is the main image.</p>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {photos.map((p, i) => (
              <li key={p.id} draggable onDragStart={() => setDragId(p.id)} onDragEnd={() => setDragId(null)}
                onDragOver={(e) => { e.preventDefault(); if (dragId && dragId !== p.id) move(dragId, p.id); }}
                className={clsx("group relative cursor-move", dragId === p.id && "opacity-40")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="aspect-[3/4] w-full bg-porcelain object-cover" />
                {i === 0 && <span className="absolute left-1 top-1 bg-ink px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-ivory">Main</span>}
                <button type="button" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(p.url); onChange(photos.filter((x) => x.id !== p.id)); }}
                  className="absolute right-1 top-1 h-6 w-6 rounded-full bg-ivory/90 text-sm text-ink shadow">×</button>
                {colours.length > 1 && (
                  <select value={p.color ?? ""} onChange={(e) => onChange(photos.map((x) => (x.id === p.id ? { ...x, color: e.target.value || null } : x)))}
                    className={clsx(ui.select, "mt-1 h-7 px-1 py-0 text-[11px]")} aria-label="Colour shown">
                    <option value="">All colours</option>
                    {colours.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
