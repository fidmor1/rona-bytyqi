"use client";
import { useState } from "react";
import clsx from "clsx";
import { deleteFaq, saveFaq } from "@/app/admin/(panel)/content/actions";
import { ui } from "@/components/admin/ui";
import { ActionForm, I18nField, Result, Submit } from "@/components/admin/products/form-kit";

type T = Record<string, string | undefined>;
export interface FaqView { id: string; question: T; answer: T; sort_order: number; is_active: boolean }

export function FaqForm({ faq, onDone }: { faq?: FaqView; onDone?: () => void }) {
  return (
    <ActionForm action={saveFaq} resetOnSuccess={!faq} onResult={(r) => r?.ok && onDone?.()} className="space-y-4">
      {(state) => (
        <>
          {faq && <input type="hidden" name="id" value={faq.id} />}
          <I18nField name="question" label="Question" value={faq?.question} required />
          <I18nField name="answer" label="Answer" value={faq?.answer} multiline rows={4} required />
          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={faq?.is_active ?? true} className={ui.checkbox} /> Visible</label>
            <label className="flex items-center gap-2 text-sm">Order <input name="sort_order" type="number" defaultValue={faq?.sort_order ?? 0} className={clsx(ui.input, "h-9 w-20")} /></label>
            <Submit>{faq ? "Save" : "Add question"}</Submit>
            <Result state={state} />
          </div>
        </>
      )}
    </ActionForm>
  );
}

export function FaqItem({ faq }: { faq: FaqView }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="bg-white">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="w-8 text-xs text-stone">{faq.sort_order}</span>
        <button type="button" onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-left text-sm">
          <span className={clsx("font-medium", !faq.is_active && "text-stone line-through")}>{faq.question.en}</span>
          {!faq.question.sq && <span className="ml-2 text-xs text-gold-deep">Albanian missing</span>}
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs text-stone hover:text-ink">{open ? "Close" : "Edit"}</button>
        <ActionForm action={deleteFaq} confirm="Delete this question?">
          {(state) => (<><input type="hidden" name="id" value={faq.id} /><button className="text-xs text-stone hover:text-danger" title={state?.error}>Delete</button></>)}
        </ActionForm>
      </div>
      {open && <div className="border-t border-line p-4"><FaqForm faq={faq} onDone={() => setOpen(false)} /></div>}
    </li>
  );
}
