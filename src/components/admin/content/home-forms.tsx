"use client";
/* eslint-disable @next/next/no-img-element -- admin previews of blob: and storage URLs */
import { useMemo, useState } from "react";
import clsx from "clsx";
import { saveFeatured, saveHero, saveSections } from "@/app/admin/(panel)/content/actions";
import { Field, ui } from "@/components/admin/ui";
import { ActionForm, I18nField, Result, Submit } from "@/components/admin/products/form-kit";
import { HOME_SECTIONS, SECTION_INFO, type HomeSection } from "@/lib/admin/a-content";
import { ImageField } from "@/components/admin/content/image-field";

type T = Record<string, string | undefined>;

export function HeroForm({ hero, imageUrl, mobileUrl, videoUrl }: {
  hero: { eyebrow?: T; headline?: T; subheadline?: T; cta_label?: T; cta_href?: string };
  imageUrl: string | null; mobileUrl: string | null; videoUrl?: string | null;
}) {
  return (
    <ActionForm action={saveHero} className="space-y-5">
      {(state) => (
        <>
          <div className="grid gap-5 md:grid-cols-[2fr_1fr]">
            <ImageField name="image" label="Desktop image" current={imageUrl} hint="Landscape, at least 2400 px wide. Without an image a dark elegant background is shown." />
            <ImageField name="mobile_image" label="Mobile image (optional)" current={mobileUrl} aspect="aspect-[9/14] max-h-72" hint="Portrait. If empty, the desktop image is used." />
          </div>
          <VideoField current={videoUrl ?? null} />
          <I18nField name="eyebrow" label="Small text above the headline" value={hero.eyebrow} />
          <I18nField name="headline" label="Headline" value={hero.headline} required />
          <I18nField name="subheadline" label="Text under the headline" value={hero.subheadline} multiline rows={2} />
          <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <I18nField name="cta_label" label="Button text" value={hero.cta_label} />
            <Field label="Button goes to" hint="e.g. /shop or /shop/evening-dresses">
              <input name="cta_href" defaultValue={hero.cta_href ?? "/shop"} className={ui.input} />
            </Field>
          </div>
          <div className="flex items-center gap-3"><Submit pendingLabel="Saving (uploading images can take a moment)…">Save hero</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}

export function SectionsForm({ sections, categories }: {
  sections: Record<string, unknown>; categories: { slug: string; name: string }[];
}) {
  const initial = useMemo(() => {
    const saved = Array.isArray(sections.order) ? (sections.order as string[]).filter((k): k is HomeSection => (HOME_SECTIONS as readonly string[]).includes(k)) : [];
    return [...new Set([...saved, ...HOME_SECTIONS])];
  }, [sections.order]);
  const [order, setOrder] = useState<HomeSection[]>(initial);
  const [cats, setCats] = useState<string[]>(Array.isArray(sections.category_blocks) ? (sections.category_blocks as string[]) : []);
  const move = (i: number, d: -1 | 1) => setOrder((o) => {
    const n = [...o];
    const j = i + d;
    if (j < 0 || j >= n.length) return o;
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  return (
    <ActionForm action={saveSections} className="space-y-5">
      {(state) => (
        <>
          <input type="hidden" name="order" value={order.join(",")} />
          {cats.map((c) => <input key={c} type="hidden" name="category_blocks" value={c} />)}
          <ol className="divide-y divide-line rounded-sm border border-line">
            {order.map((k, i) => {
              const info = SECTION_INFO[k];
              return (
                <li key={k} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex flex-col">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="h-4 text-xs text-stone hover:text-ink disabled:opacity-20" aria-label="Move up">▲</button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === order.length - 1} className="h-4 text-xs text-stone hover:text-ink disabled:opacity-20" aria-label="Move down">▼</button>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{info.label}</div>
                    <div className="text-xs text-stone">{info.hint}</div>
                  </div>
                  {info.toggle && (
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" name={k} defaultChecked={sections[k] !== false} className={ui.checkbox} /> Show
                    </label>
                  )}
                </li>
              );
            })}
          </ol>
          <Field label="Category tiles" hint="Pick up to 6, in the order they should appear.">
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => {
                const idx = cats.indexOf(c.slug);
                return (
                  <button type="button" key={c.slug}
                    onClick={() => setCats((s) => (idx >= 0 ? s.filter((x) => x !== c.slug) : s.length < 6 ? [...s, c.slug] : s))}
                    className={clsx("rounded-full border px-3 py-1.5 text-xs", idx >= 0 ? "border-ink bg-ink text-ivory" : "border-line hover:border-ink")}>
                    {idx >= 0 && <span className="mr-1 opacity-70">{idx + 1}.</span>}{c.name}
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="flex items-center gap-3"><Submit>Save sections</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}

export interface PickProduct { id: string; name: string; status: string; thumb: string | null; category: string }

export function FeaturedPicker({ products, selected }: { products: PickProduct[]; selected: string[] }) {
  const [ids, setIds] = useState<string[]>(selected.filter((id) => products.some((p) => p.id === id)));
  const [q, setQ] = useState("");
  const byId = new Map(products.map((p) => [p.id, p]));
  const results = products.filter((p) => !ids.includes(p.id) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 40);
  const move = (i: number, d: -1 | 1) => setIds((o) => { const n = [...o]; const j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n; });
  return (
    <ActionForm action={saveFeatured}>
      {(state) => (
        <>
          <input type="hidden" name="ids" value={JSON.stringify(ids)} />
          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[11px] uppercase tracking-[0.14em] text-stone">Featured ({ids.length})</h3>
              {ids.length === 0 ? <p className="rounded-sm border border-dashed border-line p-6 text-center text-sm text-stone">No featured dresses — the section is hidden.</p> : (
                <ol className="divide-y divide-line rounded-sm border border-line">
                  {ids.map((id, i) => {
                    const p = byId.get(id)!;
                    return (
                      <li key={id} className="flex items-center gap-3 px-3 py-2">
                        <span className="w-5 text-xs text-stone">{i + 1}</span>
                        <Thumb src={p.thumb} />
                        <div className="min-w-0 flex-1 text-sm"><div className="truncate">{p.name}</div>{p.status !== "published" && <div className="text-xs text-gold-deep">Not published — will not show</div>}</div>
                        <button type="button" onClick={() => move(i, -1)} className="text-xs text-stone hover:text-ink" aria-label="Move up">▲</button>
                        <button type="button" onClick={() => move(i, 1)} className="text-xs text-stone hover:text-ink" aria-label="Move down">▼</button>
                        <button type="button" onClick={() => setIds((s) => s.filter((x) => x !== id))} className="text-xs text-stone hover:text-danger">Remove</button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dresses to add…" className={clsx(ui.input, "mb-2")} />
              <ul className="max-h-96 divide-y divide-line overflow-y-auto rounded-sm border border-line">
                {results.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setIds((s) => [...s, p.id])} disabled={ids.length >= 24} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-porcelain disabled:opacity-40">
                      <Thumb src={p.thumb} />
                      <span className="min-w-0 flex-1 truncate">{p.name}<span className="ml-2 text-xs text-stone">{p.category}</span></span>
                      <span className="text-xs text-gold-deep">+ Add</span>
                    </button>
                  </li>
                ))}
                {results.length === 0 && <li className="px-3 py-4 text-sm text-stone">No products found.</li>}
              </ul>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3"><Submit>Save featured</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}

function Thumb({ src }: { src: string | null }) {
  return <div className="h-12 w-9 shrink-0 overflow-hidden rounded-sm bg-porcelain">{src && <img src={src} alt="" className="h-full w-full object-cover" />}</div>;
}

/** Optional background video; the hero image stays as the poster and the fallback. */
function VideoField({ current }: { current: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const shown = preview ?? (remove ? null : current);
  return (
    <div>
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Background video (optional)</span>
      <div className="relative mb-2 aspect-[16/9] max-h-64 overflow-hidden rounded-sm border border-line bg-porcelain">
        {shown ? <video src={shown} muted loop autoPlay playsInline className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-mist">No video — the image is shown</div>}
      </div>
      <input type="file" name="video" accept="video/mp4,video/webm"
        onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); if (f) setRemove(false); }}
        className="block w-full text-xs file:mr-3 file:rounded-sm file:border file:border-line file:bg-white file:px-3 file:py-1.5 file:text-xs" />
      <p className="mt-1 text-xs text-stone">MP4 or WebM, up to 25 MB. It plays silently on a loop; the image above is shown while it loads and to visitors who prefer reduced motion.</p>
      {current && !preview && (
        <label className="mt-2 flex items-center gap-2 text-xs text-stone">
          <input type="checkbox" name="remove_video" checked={remove} onChange={(e) => setRemove(e.target.checked)} className={ui.checkbox} /> Remove video
        </label>
      )}
    </div>
  );
}
