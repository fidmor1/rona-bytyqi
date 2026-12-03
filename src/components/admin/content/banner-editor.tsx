"use client";
/* eslint-disable @next/next/no-img-element -- admin previews of blob: and storage URLs */
import { useState } from "react";
import clsx from "clsx";
import { deleteBanner, saveBanner } from "@/app/admin/(panel)/content/actions";
import { Field, StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm, I18nField, Result, Submit } from "@/components/admin/products/form-kit";
import { BANNER_PLACEMENTS } from "@/lib/admin/a-content";
import { ImageField } from "@/components/admin/content/image-field";

type T = Record<string, string | undefined>;
export interface BannerView {
  id: string; placement: string; title: T; body: T; cta_label: T; link_url: string | null; imageUrl: string | null;
  starts_at: string | null; ends_at: string | null; is_active: boolean; sort_order: number; state: "live" | "scheduled" | "ended" | "off";
}

/** datetime-local works in the browser's time zone; we post ISO (UTC) in hidden fields. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function DateTime({ name, label, value }: { name: string; label: string; value: string | null }) {
  const [local, setLocal] = useState(toLocalInput(value));
  return (
    <Field label={label}>
      <input type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className={ui.input} />
      <input type="hidden" name={name} value={local ? new Date(local).toISOString() : ""} />
    </Field>
  );
}

export function BannerForm({ banner, onDone }: { banner?: BannerView; onDone?: () => void }) {
  const [placement, setPlacement] = useState(banner?.placement ?? "home_promo");
  const p = BANNER_PLACEMENTS.find((x) => x.value === placement);
  return (
    <ActionForm action={saveBanner} resetOnSuccess={!banner} onResult={(r) => r?.ok && onDone?.()} className="space-y-4">
      {(state) => (
        <>
          {banner && <input type="hidden" name="id" value={banner.id} />}
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Where" hint={p?.hint}>
              <select name="placement" value={placement} onChange={(e) => setPlacement(e.target.value)} className={ui.select}>
                {BANNER_PLACEMENTS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </select>
            </Field>
            <DateTime name="starts_at" label="Show from (optional)" value={banner?.starts_at ?? null} />
            <DateTime name="ends_at" label="Show until (optional)" value={banner?.ends_at ?? null} />
          </div>
          <I18nField name="title" label="Title" value={banner?.title} required />
          {placement !== "announcement" && <I18nField name="body" label="Text" value={banner?.body} multiline rows={2} />}
          <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <I18nField name="cta_label" label="Button / link text" value={banner?.cta_label} />
            <Field label="Link" hint="/shop, /collections/… or https://"><input name="link_url" defaultValue={banner?.link_url ?? ""} className={ui.input} /></Field>
          </div>
          {placement !== "announcement" && <div className="max-w-md"><ImageField name="image" label="Image" current={banner?.imageUrl ?? null} /></div>}
          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={banner?.is_active ?? true} className={ui.checkbox} /> Active</label>
            <label className="flex items-center gap-2 text-sm">Order <input name="sort_order" type="number" defaultValue={banner?.sort_order ?? 0} className={clsx(ui.input, "h-9 w-20")} /></label>
          </div>
          <div className="flex items-center gap-3"><Submit>{banner ? "Save banner" : "Create banner"}</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}

const STATE_LABEL = { live: ["Live", "ok"], scheduled: ["Scheduled", "info"], ended: ["Ended", "neutral"], off: ["Off", "neutral"] } as const;

export function BannerItem({ banner }: { banner: BannerView }) {
  const [open, setOpen] = useState(false);
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : null);
  return (
    <div className="rounded-sm border border-line bg-white">
      <div className="flex items-center gap-4 p-4">
        <div className="h-14 w-24 shrink-0 overflow-hidden rounded-sm bg-porcelain">{banner.imageUrl && <img src={banner.imageUrl} alt="" className="h-full w-full object-cover" />}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{banner.title.en}</span>
            <StatusBadge status={banner.state} label={STATE_LABEL[banner.state][0]} tone={STATE_LABEL[banner.state][1]} />
          </div>
          <div className="text-xs text-stone">
            {BANNER_PLACEMENTS.find((p) => p.value === banner.placement)?.label}
            {(banner.starts_at || banner.ends_at) && <> · {fmt(banner.starts_at) ?? "now"} → {fmt(banner.ends_at) ?? "no end"}</>}
          </div>
        </div>
        <button type="button" onClick={() => setOpen((o) => !o)} className={ui.btnSecondary}>{open ? "Close" : "Edit"}</button>
        <ActionForm action={deleteBanner} confirm="Delete this banner?">
          {(state) => (<><input type="hidden" name="id" value={banner.id} /><button className="text-xs text-stone hover:text-danger" title={state?.error}>Delete</button></>)}
        </ActionForm>
      </div>
      {open && <div className="border-t border-line p-4"><BannerForm banner={banner} onDone={() => setOpen(false)} /></div>}
    </div>
  );
}
