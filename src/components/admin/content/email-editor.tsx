"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { saveEmailTemplate } from "@/app/admin/(panel)/content/actions";
import { ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";
import { fillTemplate, renderMarkdown } from "@/lib/email/markdown";
import { emailLayout } from "@/lib/email/layout";

type T = Record<string, string | undefined>;

/** Example values for the preview only — never sent. */
const SAMPLE: Record<string, string> = {
  customer_name: "Ana Krasniqi", order_number: "RB-100245", order_link: "https://example.com/en/order/RB-100245",
  items: "- Example Gown — S / Black × 1 — €0.00 (made to order)", total: "€0.00",
  payment_instructions: "**How to pay** — the instructions of the chosen transfer method appear here.",
  payment_method: "Western Union", dispatch_estimate: "Expected dispatch from Kosovo: 12 January – 16 January.",
  carrier: "DHL Express", tracking_number: "1234567890", tracking_url: "https://example.com/track",
  customs_notice: "For international deliveries, import charges may be payable on delivery.", review_link: "https://example.com/review",
  country: "DE", admin_link: "https://example.com/admin/orders/1", refund_amount: "€0.00", return_status: "Approved",
};

export function EmailEditor({ tplKey, subject, body, enabled, variables, siteUrl }: {
  tplKey: string; subject: T; body: T; enabled: boolean; variables: string[]; siteUrl: string;
}) {
  const [lang, setLang] = useState<"en" | "sq">("en");
  const [subj, setSubj] = useState({ en: subject.en ?? "", sq: subject.sq ?? "" });
  const [text, setText] = useState({ en: body.en ?? "", sq: body.sq ?? "" });
  const html = useMemo(() => {
    const vars = Object.fromEntries(variables.map((v) => [v, SAMPLE[v] ?? `[${v}]`]));
    const s = fillTemplate(subj[lang], vars);
    return emailLayout(renderMarkdown(fillTemplate(text[lang], vars).replace(/\n{3,}/g, "\n\n")), { preheader: s, siteUrl });
  }, [lang, subj, text, variables, siteUrl]);
  const unknown = [...new Set(((subj.en + text.en + subj.sq + text.sq).match(/\{\{\s*(\w+)\s*\}\}/g) ?? []).map((m) => m.replace(/[{}\s]/g, "")))].filter((v) => !variables.includes(v));
  return (
    <ActionForm action={saveEmailTemplate} className="space-y-4">
      {(state) => (
        <>
          <input type="hidden" name="key" value={tplKey} />
          <input type="hidden" name="subject_en" value={subj.en} /><input type="hidden" name="subject_sq" value={subj.sq} />
          <input type="hidden" name="body_en" value={text.en} /><input type="hidden" name="body_sq" value={text.sq} />
          <div className="flex gap-1">
            {(["en", "sq"] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={clsx("rounded-sm px-3 py-1 text-xs uppercase tracking-[0.12em]", lang === l ? "bg-ink text-ivory" : "text-stone hover:text-ink")}>
                {l === "en" ? "English" : "Shqip"}
              </button>
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Subject</span>
                <input value={subj[lang]} onChange={(e) => setSubj((s) => ({ ...s, [lang]: e.target.value }))} className={ui.input} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Text</span>
                <textarea value={text[lang]} onChange={(e) => setText((s) => ({ ...s, [lang]: e.target.value }))} rows={20} className={clsx(ui.textarea, "font-mono text-[13px] leading-relaxed")} />
              </label>
              <div>
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Insert a value (click)</span>
                <div className="flex flex-wrap gap-1.5">
                  {variables.map((v) => (
                    <button key={v} type="button" onClick={() => setText((s) => ({ ...s, [lang]: `${s[lang]}{{${v}}}` }))} className="rounded-full border border-line px-2.5 py-1 font-mono text-[11px] hover:border-ink">{`{{${v}}}`}</button>
                  ))}
                </div>
                {unknown.length > 0 && <p className="mt-2 text-xs text-danger">Unknown values (they will be left empty): {unknown.join(", ")}</p>}
              </div>
            </div>
            <div>
              <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">Preview with example values</span>
              <iframe title="E-mail preview" srcDoc={html} sandbox="" className="h-[640px] w-full rounded-sm border border-line bg-white" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_enabled" defaultChecked={enabled} className={ui.checkbox} /> Send this e-mail</label>
            <Submit>Save template</Submit>
            <Result state={state} />
          </div>
        </>
      )}
    </ActionForm>
  );
}
