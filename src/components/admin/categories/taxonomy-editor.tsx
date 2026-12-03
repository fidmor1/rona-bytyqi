"use client";
import { useState } from "react";
import clsx from "clsx";
import { deleteCategory, deleteCollection, saveCategory, saveCollection } from "@/app/admin/(panel)/categories/actions";
import { Field, StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm, Check, I18nField, Result, Submit } from "@/components/admin/products/form-kit";

type Item = {
  id: string; slug: string; name: Record<string, string>; description: Record<string, string>; sort_order: number; is_active: boolean;
  show_in_nav?: boolean; is_featured?: boolean; parent_id?: string | null; seo_title?: Record<string, string>; seo_description?: Record<string, string>;
  imageUrl: string | null; count: number;
};

export function TaxonomyEditor({ kind, items, parents = [] }: { kind: "categories" | "collections"; items: Item[]; parents?: { id: string; name: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const cat = kind === "categories";
  const save = cat ? saveCategory : saveCollection;
  const del = cat ? deleteCategory : deleteCollection;

  const form = (item?: Item) => (
    <ActionForm action={save} onResult={(r) => r?.ok && !item && setOpen(null)} className="space-y-4 bg-porcelain/60 p-4">
      {(state) => (
        <>
          {item && <input type="hidden" name="id" value={item.id} />}
          <I18nField name="name" label="Name *" value={item?.name} required />
          <I18nField name="description" label="Description" value={item?.description} multiline rows={2} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Web address"><input name="slug" defaultValue={item?.slug} placeholder="auto from name" className={ui.input} /></Field>
            <Field label="Sort order"><input name="sort_order" type="number" defaultValue={item?.sort_order ?? 0} className={ui.input} /></Field>
            {cat && (
              <Field label="Parent category">
                <select name="parent_id" defaultValue={item?.parent_id ?? ""} className={ui.select}>
                  <option value="">— Top level —</option>
                  {parents.filter((p) => p.id !== item?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            )}
          </div>
          <div className="flex flex-wrap gap-6">
            <Check name="is_active" defaultChecked={item?.is_active ?? true} label="Visible in shop" />
            {cat ? <Check name="show_in_nav" defaultChecked={item?.show_in_nav ?? false} label="Show in main menu" />
                 : <Check name="is_featured" defaultChecked={item?.is_featured ?? false} label="Feature on homepage" />}
          </div>
          <Field label="Image" hint="Landscape or portrait editorial photo; optimised automatically.">
            <div className="flex items-center gap-3">
              {item?.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.imageUrl} alt="" className="h-16 w-12 object-cover" />
              )}
              <input type="file" name="image" accept="image/*" className="text-sm" />
              {item?.imageUrl && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="remove_image" className={ui.checkbox} /> Remove</label>}
            </div>
          </Field>
          {cat && (
            <details className="text-sm">
              <summary className="cursor-pointer text-stone">SEO</summary>
              <div className="mt-3 space-y-3">
                <I18nField name="seo_title" label="SEO title" value={item?.seo_title} />
                <I18nField name="seo_description" label="SEO description" value={item?.seo_description} multiline rows={2} />
              </div>
            </details>
          )}
          <div className="flex items-center gap-3"><Submit>{item ? "Save" : "Create"}</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );

  return (
    <div>
      <ul className="-mx-5 divide-y divide-line border-y border-line">
        {items.map((i) => (
          <li key={i.id}>
            <div className="flex items-center gap-3 px-5 py-3">
              {i.imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={i.imageUrl} alt="" className="h-12 w-9 object-cover" />
                : <span className="silk h-12 w-9" />}
              <div className="min-w-0 flex-1">
                <div className="font-medium">{i.name.en}{i.name.sq && <span className="ml-2 text-xs font-normal text-stone">{i.name.sq}</span>}</div>
                <div className="text-xs text-stone">/{i.slug} · {i.count} dress{i.count === 1 ? "" : "es"}</div>
              </div>
              <div className="hidden gap-1 sm:flex">
                {!i.is_active && <StatusBadge status="inactive" label="Hidden" />}
                {i.show_in_nav && <StatusBadge status="info" tone="info" label="In menu" />}
                {i.is_featured && <StatusBadge status="info" tone="info" label="Homepage" />}
              </div>
              <button type="button" onClick={() => setOpen(open === i.id ? null : i.id)} className={ui.btnSecondary}>{open === i.id ? "Close" : "Edit"}</button>
              <ActionForm action={del} confirm={`Delete “${i.name.en}”? ${i.count ? `${i.count} dresses will no longer be assigned to it.` : ""}`}>
                <input type="hidden" name="id" value={i.id} />
                <button className="px-2 text-stone hover:text-danger" aria-label="Delete">×</button>
              </ActionForm>
            </div>
            {open === i.id && form(i)}
          </li>
        ))}
      </ul>
      <div className="mt-4">
        {open === "new" ? form() : (
          <button type="button" onClick={() => setOpen("new")} className={clsx(ui.btnPrimary)}>+ New {cat ? "category" : "collection"}</button>
        )}
      </div>
    </div>
  );
}
