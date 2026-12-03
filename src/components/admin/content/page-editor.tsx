"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { deletePage, savePage } from "@/app/admin/(panel)/content/actions";
import { Field, Notice, ui } from "@/components/admin/ui";
import { ActionForm, I18nField, Result, Submit } from "@/components/admin/products/form-kit";
import { renderMarkdown } from "@/lib/email/markdown";

type T = Record<string, string | undefined>;
export interface PageData { slug: string; title: T; body: T; seo_description: T; is_published: boolean; needs_legal_review: boolean }

export function PageEditor({ page, isNew }: { page: PageData; isNew?: boolean }) {
  const router = useRouter();
  const [lang, setLang] = useState<"en" | "sq">("en");
  const [body, setBody] = useState({ en: page.body.en ?? "", sq: page.body.sq ?? "" });
  const [review, setReview] = useState(page.needs_legal_review);
  const [published, setPublished] = useState(page.is_published);
  const placeholders = (body.en + body.sq).match(/\[[^\]]{3,60}\](?!\()/g) ?? [];
  return (
    <ActionForm action={savePage} onResult={(r) => { if (r?.ok && isNew) router.push(`/admin/content/pages/${(r.data as { slug: string }).slug}`); else if (r?.ok) router.refresh(); }} className="space-y-5">
      {(state) => (
        <>
          <input type="hidden" name="is_new" value={isNew ? "1" : ""} />
          <input type="hidden" name="body_en" value={body.en} />
          <input type="hidden" name="body_sq" value={body.sq} />
          {isNew ? (
            <Field label="Page address" hint="Lowercase letters, numbers and dashes, e.g. size-guide → /en/size-guide">
              <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} />
            </Field>
          ) : <input type="hidden" name="slug" value={page.slug} />}
          <I18nField name="title" label="Title" value={page.title} required />

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex gap-1">
                {(["en", "sq"] as const).map((l) => (
                  <button key={l} type="button" onClick={() => setLang(l)} className={clsx("rounded-sm px-3 py-1 text-xs uppercase tracking-[0.12em]", lang === l ? "bg-ink text-ivory" : "text-stone hover:text-ink")}>
                    {l === "en" ? "English" : "Shqip"}
                  </button>
                ))}
              </div>
              <span className="text-xs text-stone"># Heading · ## Subheading · **bold** · _italic_ · - list · [text](https://link)</span>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <textarea value={body[lang]} onChange={(e) => setBody((b) => ({ ...b, [lang]: e.target.value }))} rows={26}
                className={clsx(ui.textarea, "font-mono text-[13px] leading-relaxed")} aria-label="Page text" />
              <div className="max-h-[640px] overflow-y-auto rounded-sm border border-line bg-ivory px-6 py-5">
                <div className="mb-2 text-[10px] uppercase tracking-[0.16em] text-mist">Preview</div>
                <div className="prose-rb text-sm leading-relaxed [&_a]:underline [&_h1]:mb-3 [&_h1]:font-serif [&_h1]:text-3xl [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:font-serif [&_h2]:text-xl [&_h3]:mt-4 [&_h3]:font-medium [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-3"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(body[lang] || "_Nothing written yet._") }} />
              </div>
            </div>
          </div>

          <I18nField name="seo_description" label="Search engine description" value={page.seo_description} multiline rows={2} hint="One or two sentences shown by Google. About 150 characters." />

          {placeholders.length > 0 && (
            <Notice tone="warn">This page still has placeholders to fill in: {[...new Set(placeholders)].slice(0, 8).join(", ")}{placeholders.length > 8 ? "…" : ""}</Notice>
          )}

          <div className="space-y-3 rounded-sm border border-line bg-porcelain p-4">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="needs_legal_review" checked={review} onChange={(e) => { setReview(e.target.checked); if (e.target.checked) setPublished(false); }} className={clsx(ui.checkbox, "mt-0.5")} />
              <span><b>Needs legal review.</b> Keep this ticked until a qualified legal professional has checked the text. A page marked like this cannot be published.</span>
            </label>
            <label className={clsx("flex items-start gap-3 text-sm", review && "opacity-50")}>
              <input type="checkbox" name="is_published" checked={published} disabled={review} onChange={(e) => setPublished(e.target.checked)} className={clsx(ui.checkbox, "mt-0.5")} />
              <span><b>Published</b> — visible on the website.</span>
            </label>
          </div>
          <div className="flex items-center gap-3"><Submit>{isNew ? "Create page" : "Save page"}</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}

export function DeletePageButton({ slug, disabled }: { slug: string; disabled: boolean }) {
  const router = useRouter();
  return (
    <ActionForm action={deletePage} confirm="Delete this page permanently?" onResult={(r) => r?.ok && router.push("/admin/content/pages")}>
      {(state) => (
        <>
          <input type="hidden" name="slug" value={slug} />
          <button disabled={disabled} title={disabled ? "Unpublish the page first" : state?.error} className={ui.btnDanger}>Delete page</button>
        </>
      )}
    </ActionForm>
  );
}
