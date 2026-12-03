"use client";
import { useState } from "react";
import clsx from "clsx";
import { updateProduct } from "@/app/admin/(panel)/products/actions";
import { Card, Field, ui } from "@/components/admin/ui";
import { ActionForm, Check, EuroInput, I18nField, Result, Submit } from "@/components/admin/products/form-kit";
import type { Product } from "@/lib/types";

const cents = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));

const TABS = ["Basics", "Prices", "Fulfilment", "Details", "Shipping & customs", "Merchandising", "SEO"] as const;

export function ProductEditForm({ product: p, categories, collections, selectedCollections, prices, sizeGuides }: {
  product: Product;
  categories: { id: string; name: string }[];
  collections: { id: string; name: string }[];
  selectedCollections: string[];
  prices: { currency: string; price_cents: number; sale_price_cents: number | null }[];
  sizeGuides: { id: string; name: string }[];
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Basics");
  const [type, setType] = useState(p.fulfilment_type);
  const priceFor = (c: string) => prices.find((x) => x.currency === c);
  const section = (t: (typeof TABS)[number]) => clsx("space-y-4", tab !== t && "hidden");

  return (
    <ActionForm action={updateProduct}>
      {(state) => (
        <Card
          title={
            <div className="-my-1 flex gap-1 overflow-x-auto no-scrollbar">
              {TABS.map((t) => (
                <button type="button" key={t} onClick={() => setTab(t)}
                  className={clsx("whitespace-nowrap rounded-sm px-3 py-1.5 text-[11px] uppercase tracking-[0.12em]", tab === t ? "bg-ink text-ivory" : "text-stone hover:text-ink")}>
                  {t}
                </button>
              ))}
            </div>
          }
        >
          <input type="hidden" name="id" value={p.id} />

          <div className={section("Basics")}>
            <I18nField name="name" label="Name *" value={p.name} required />
            <I18nField name="description" label="Description" value={p.description} multiline rows={6} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Category">
                <select name="category_id" defaultValue={p.category_id ?? ""} className={ui.select}>
                  <option value="">— None —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Status">
                <select name="status" defaultValue={p.status} className={ui.select}>
                  <option value="draft">Draft (hidden)</option>
                  <option value="published">Published (live)</option>
                  <option value="unpublished">Unpublished (hidden)</option>
                  <option value="archived">Archived</option>
                </select>
              </Field>
              <Field label="SKU (product code)"><input name="sku" defaultValue={p.sku} required className={clsx(ui.input, "uppercase")} /></Field>
              <Field label="Web address" hint="Lowercase words with dashes." className="sm:col-span-3">
                <div className="flex items-center"><span className="mr-1 text-sm text-stone">/product/</span><input name="slug" defaultValue={p.slug} className={ui.input} /></div>
              </Field>
            </div>
          </div>

          <div className={section("Prices")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Price (EUR) *"><EuroInput name="price" defaultValue={cents(p.price_cents)} required /></Field>
              <Field label="Sale price (EUR)" hint="Empty = not on sale."><EuroInput name="sale_price" defaultValue={cents(p.sale_price_cents)} /></Field>
            </div>
            <div>
              <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Fixed regional prices (optional)</span>
              <p className="mb-3 text-xs text-stone">If set, customers paying or browsing in that currency see exactly this price instead of a converted one. Leave empty to convert from EUR automatically.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {(["USD", "GBP", "CHF"] as const).map((c) => (
                  <div key={c} className="rounded-sm border border-line p-3">
                    <div className="mb-2 text-xs font-medium">{c}</div>
                    <input name={`price_${c}`} inputMode="decimal" placeholder="Regular" defaultValue={cents(priceFor(c)?.price_cents)} className={clsx(ui.input, "mb-2")} />
                    <input name={`sale_${c}`} inputMode="decimal" placeholder="Sale" defaultValue={cents(priceFor(c)?.sale_price_cents)} className={ui.input} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={section("Fulfilment")}>
            <Field label="Fulfilment type">
              <select name="fulfilment_type" value={type} onChange={(e) => setType(e.target.value as Product["fulfilment_type"])} className={ui.select}>
                <option value="ready_to_ship">Ready to ship — sold from studio stock</option>
                <option value="made_to_order">Made to order — limited by production capacity</option>
              </select>
            </Field>
            <div className={clsx("grid gap-4 sm:grid-cols-2", type !== "ready_to_ship" && "hidden")}>
              <Field label="Dispatch from (working days after payment)" hint="Empty = store default."><input name="dispatch_days_min" type="number" min={0} defaultValue={p.dispatch_days_min ?? ""} className={ui.input} /></Field>
              <Field label="Dispatch to (working days)"><input name="dispatch_days_max" type="number" min={0} defaultValue={p.dispatch_days_max ?? ""} className={ui.input} /></Field>
            </div>
            <div className={clsx("grid gap-4 sm:grid-cols-3", type !== "made_to_order" && "hidden")}>
              <Field label="Production from (working days)"><input name="production_days_min" type="number" min={0} defaultValue={p.production_days_min ?? ""} className={ui.input} /></Field>
              <Field label="Production to (working days)" hint="Required to publish."><input name="production_days_max" type="number" min={1} defaultValue={p.production_days_max ?? ""} className={ui.input} /></Field>
              <Field label="Capacity units per piece"><input name="production_units" type="number" min={1} defaultValue={p.production_units} className={ui.input} /></Field>
              <div className="sm:col-span-3"><Check name="allows_custom_measurements" defaultChecked={p.allows_custom_measurements} label="Customer may send custom measurements" /></div>
            </div>
          </div>

          <div className={section("Details")}>
            <I18nField name="fabric" label="Fabric" value={p.fabric} placeholder="e.g. Silk satin" />
            <I18nField name="material" label="Material composition" value={p.material} placeholder="e.g. 100% silk; lining 95% viscose 5% elastane" />
            <I18nField name="measurements" label="Product measurements" value={p.measurements} multiline rows={3} hint="e.g. Length from shoulder 152 cm (size S). Model is 176 cm and wears S." />
            <I18nField name="care" label="Care" value={p.care} multiline rows={2} />
            <Field label="Size guide">
              <select name="size_guide_id" defaultValue={p.size_guide_id ?? ""} className={ui.select}>
                <option value="">— Store default —</option>
                {sizeGuides.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </Field>
          </div>

          <div className={section("Shipping & customs")}>
            <p className="text-xs text-stone">Used for shipping prices, customs declarations and commercial invoices. Confirm HS codes and origin with your customs broker — do not assume preferential Kosovo origin.</p>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Packed weight (grams)"><input name="weight_grams" type="number" min={1} defaultValue={p.weight_grams ?? ""} className={ui.input} /></Field>
              <Field label="Box length (cm)"><input name="package_length_cm" inputMode="decimal" defaultValue={p.package_length_cm ?? ""} className={ui.input} /></Field>
              <Field label="Box width (cm)"><input name="package_width_cm" inputMode="decimal" defaultValue={p.package_width_cm ?? ""} className={ui.input} /></Field>
              <Field label="Box height (cm)"><input name="package_height_cm" inputMode="decimal" defaultValue={p.package_height_cm ?? ""} className={ui.input} /></Field>
              <Field label="Country of manufacture" hint="2 letters, Kosovo = XK"><input name="country_of_manufacture" maxLength={2} defaultValue={p.country_of_manufacture ?? ""} className={clsx(ui.input, "uppercase")} /></Field>
              <Field label="HS tariff code" hint="6–10 digits"><input name="hs_code" defaultValue={p.hs_code ?? ""} className={ui.input} /></Field>
              <Field label="Customs description" className="sm:col-span-2" hint="e.g. Women's dress, woven, of silk"><input name="customs_description" defaultValue={p.customs_description ?? ""} className={ui.input} /></Field>
            </div>
          </div>

          <div className={section("Merchandising")}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Check name="is_new_arrival" defaultChecked={p.is_new_arrival} label="New Arrival" hint="Shows the label and appears in New Arrivals." />
              <Check name="is_bestseller" defaultChecked={p.is_bestseller} label="Bestseller" hint="Shows the label and appears in Best Sellers." />
              <Check name="is_featured" defaultChecked={p.is_featured} label="Featured" hint="Eligible for homepage highlights." />
            </div>
            <Field label="Sort order" hint="Lower numbers appear first."><input name="sort_order" type="number" defaultValue={p.sort_order} className={clsx(ui.input, "w-32")} /></Field>
            <div>
              <span className="mb-2 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Collections</span>
              {collections.length === 0 ? <p className="text-sm text-stone">No collections yet — create them under Categories.</p> : (
                <div className="grid gap-2 sm:grid-cols-3">
                  {collections.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="collections" value={c.id} defaultChecked={selectedCollections.includes(c.id)} className={ui.checkbox} /> {c.name}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={section("SEO")}>
            <p className="text-xs text-stone">How the dress appears in Google and when shared. Empty fields use the name and description.</p>
            <I18nField name="seo_title" label="SEO title" value={p.seo_title} hint="Around 50–60 characters." />
            <I18nField name="seo_description" label="SEO description" value={p.seo_description} multiline rows={3} hint="Around 140–160 characters." />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-line pt-5">
            <Submit>Save changes</Submit>
            <Result state={state} />
          </div>
        </Card>
      )}
    </ActionForm>
  );
}
