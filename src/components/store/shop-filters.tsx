"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import clsx from "clsx";
import { tr, type I18nText } from "@/lib/i18n/config";
import { fmt } from "@/lib/i18n/dictionaries";
import { CloseIcon } from "./icons";
import { useStore } from "./providers";

export function ShopFilters({ total, facets, categories, currency }: {
  total: number; facets: { sizes: string[]; colors: { name: string; hex: string | null }[] };
  categories: { slug: string; name: I18nText }[]; currency: string;
}) {
  const { dict, locale } = useStore();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const get = (k: string) => (sp.get(k) ?? "").split(",").filter(Boolean);

  const push = (mut: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(sp.toString());
    mut(p);
    p.delete("page");
    start(() => router.push(`${path}${p.toString() ? `?${p}` : ""}`, { scroll: false }));
  };
  const toggle = (key: string, value: string) => push((p) => {
    const cur = new Set((p.get(key) ?? "").split(",").filter(Boolean));
    cur.has(value) ? cur.delete(value) : cur.add(value);
    if (cur.size) p.set(key, [...cur].join(",")); else p.delete(key);
  });
  const setOne = (key: string, value: string | null) => push((p) => (value ? p.set(key, value) : p.delete(key)));

  const [min, setMin] = useState(sp.get("min") ?? "");
  const [max, setMax] = useState(sp.get("max") ?? "");
  useEffect(() => { setMin(sp.get("min") ?? ""); setMax(sp.get("max") ?? ""); }, [sp]);
  const activeCount = ["size", "color", "availability", "min", "max", "category", "special"].reduce((n, k) => n + get(k).length, 0);
  useEffect(() => { document.body.style.overflow = open ? "hidden" : ""; }, [open]);

  const panel = (
    <div className="space-y-9">
      {categories.length > 0 && (
        <fieldset>
          <legend className="eyebrow mb-4">{dict.shop.category}</legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip key={c.slug} active={get("category").includes(c.slug)} onClick={() => setOne("category", get("category").includes(c.slug) ? null : c.slug)}>{tr(c.name, locale)}</Chip>
            ))}
          </div>
        </fieldset>
      )}
      {facets.sizes.length > 0 && (
        <fieldset>
          <legend className="eyebrow mb-4">{dict.shop.size}</legend>
          <div className="flex flex-wrap gap-2">{facets.sizes.map((s) => <Chip key={s} active={get("size").includes(s)} onClick={() => toggle("size", s)}>{s}</Chip>)}</div>
        </fieldset>
      )}
      {facets.colors.length > 0 && (
        <fieldset>
          <legend className="eyebrow mb-4">{dict.shop.color}</legend>
          <div className="flex flex-wrap gap-2">
            {facets.colors.map((c) => (
              <Chip key={c.name} active={get("color").includes(c.name)} onClick={() => toggle("color", c.name)}>
                <span className="mr-2 inline-block h-3 w-3 rounded-full border border-line align-[-1px]" style={{ background: c.hex ?? "#e4d5c0" }} />{c.name}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend className="eyebrow mb-4">{dict.shop.availability}</legend>
        <div className="flex flex-wrap gap-2">
          <Chip active={sp.get("availability") === "ready_to_ship"} onClick={() => setOne("availability", sp.get("availability") === "ready_to_ship" ? null : "ready_to_ship")}>{dict.shop.inStock}</Chip>
          <Chip active={sp.get("availability") === "made_to_order"} onClick={() => setOne("availability", sp.get("availability") === "made_to_order" ? null : "made_to_order")}>{dict.shop.madeToOrder}</Chip>
          <Chip active={sp.get("special") === "sale"} onClick={() => setOne("special", sp.get("special") === "sale" ? null : "sale")}>{dict.shop.onSale}</Chip>
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-4">{dict.shop.price} ({currency})</legend>
        <form className="flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); push((p) => { min ? p.set("min", min) : p.delete("min"); max ? p.set("max", max) : p.delete("max"); }); }}>
          <label className="flex-1"><span className="sr-only">{dict.shop.min}</span><input inputMode="numeric" pattern="[0-9]*" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} placeholder={dict.shop.min} className="field" /></label>
          <span className="pb-3 text-mist">—</span>
          <label className="flex-1"><span className="sr-only">{dict.shop.max}</span><input inputMode="numeric" pattern="[0-9]*" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} placeholder={dict.shop.max} className="field" /></label>
          <button className="pb-3 text-[11px] uppercase tracking-[0.18em]">{dict.common.apply}</button>
        </form>
      </fieldset>
    </div>
  );

  return (
    <>
      <div className={clsx("sticky top-16 z-20 -mx-5 mb-8 flex items-center justify-between border-y border-line bg-ivory/95 px-5 py-3 backdrop-blur sm:mx-0 sm:px-0 lg:top-[124px]", pending && "opacity-70")}>
        <button onClick={() => setOpen(true)} className="text-[11px] uppercase tracking-[0.2em]">
          {dict.shop.filters}{activeCount > 0 && <span className="ml-2 rounded-full bg-ink px-1.5 py-0.5 text-[9px] text-ivory">{activeCount}</span>}
        </button>
        <span className="hidden text-[12px] text-stone sm:block">{total === 1 ? dict.shop.result : fmt(dict.shop.results, { n: total })}</span>
        <label className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em]">
          <span className="hidden sm:inline text-stone">{dict.shop.sort}</span>
          <select value={sp.get("sort") ?? "newest"} onChange={(e) => setOne("sort", e.target.value === "newest" ? null : e.target.value)} className="cursor-pointer bg-transparent uppercase tracking-[0.16em] outline-none">
            <option value="newest">{dict.shop.sortNewest}</option>
            <option value="popular">{dict.shop.sortPopular}</option>
            <option value="price_asc">{dict.shop.sortPriceAsc}</option>
            <option value="price_desc">{dict.shop.sortPriceDesc}</option>
          </select>
        </label>
      </div>
      <div className={clsx("fixed inset-0 z-[55]", open ? "pointer-events-auto" : "pointer-events-none")} aria-hidden={!open}>
        <div className={clsx("absolute inset-0 bg-ink/30 transition-opacity duration-500", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <aside className={clsx("absolute inset-y-0 left-0 flex w-full max-w-sm flex-col bg-ivory transition-transform duration-500 ease-[var(--ease-luxe)]", open ? "translate-x-0" : "-translate-x-full")}>
          <div className="flex h-16 items-center justify-between border-b border-line px-6">
            <h2 className="font-serif text-2xl">{dict.shop.filters}</h2>
            <button onClick={() => setOpen(false)} aria-label={dict.common.close}><CloseIcon /></button>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-8">{panel}</div>
          <div className="grid grid-cols-2 gap-3 border-t border-line p-5">
            <button className="btn-outline !px-3" onClick={() => start(() => router.push(path, { scroll: false }))}>{dict.shop.clear}</button>
            <button className="btn-primary !px-3" onClick={() => setOpen(false)}>{dict.shop.showResults} ({total})</button>
          </div>
        </aside>
      </div>
    </>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={clsx("border px-3.5 py-2 text-[12px] tracking-wide transition-colors", active ? "border-ink bg-ink text-ivory" : "border-line hover:border-ink")}>
      {children}
    </button>
  );
}
