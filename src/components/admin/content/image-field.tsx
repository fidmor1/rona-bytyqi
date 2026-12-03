"use client";
/* eslint-disable @next/next/no-img-element -- admin previews of blob: and storage URLs */
import { useState } from "react";
import { ui } from "@/components/admin/ui";

/** File input with current-image preview, local preview of the new file and a remove checkbox. */
export function ImageField({ name, label, current, hint, aspect = "aspect-[16/9]" }: { name: string; label: string; current: string | null; hint?: string; aspect?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const shown = preview ?? (remove ? null : current);
  return (
    <div>
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">{label}</span>
      <div className={`relative mb-2 overflow-hidden rounded-sm border border-line bg-porcelain ${aspect}`}>
        {shown ? <img src={shown} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-mist">No image</div>}
      </div>
      <input type="file" name={name} accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif"
        onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); if (f) setRemove(false); }}
        className="block w-full text-xs file:mr-3 file:rounded-sm file:border file:border-line file:bg-white file:px-3 file:py-1.5 file:text-xs" />
      {hint && <p className="mt-1 text-xs text-stone">{hint}</p>}
      {current && !preview && (
        <label className="mt-2 flex items-center gap-2 text-xs text-stone">
          <input type="checkbox" name={`remove_${name}`} checked={remove} onChange={(e) => setRemove(e.target.checked)} className={ui.checkbox} /> Remove image
        </label>
      )}
    </div>
  );
}
