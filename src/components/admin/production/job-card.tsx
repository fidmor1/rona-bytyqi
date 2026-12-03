"use client";
import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { STAGES } from "@/lib/admin/a-production-stages";
import { setJobStatus, updateJob } from "@/app/admin/(panel)/production/actions";
import { StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

export interface JobView {
  id: string;
  status: string;
  orderId: string;
  orderNumber: string;
  customer: string;
  paid: boolean;
  product: string;
  size: string;
  color: string;
  quantity: number;
  weekLabel: string;
  estimatedCompletion: string;
  estimatedCompletionLabel: string;
  overdue: boolean;
  daysLeft: number;
  assignedTo: string;
  notes: string;
  measurements: [string, string][];
}


export function JobCard({ job }: { job: JobView }) {
  const [open, setOpen] = useState(false);
  const idx = STAGES.findIndex((s) => s.value === job.status);
  const next = idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1] : null;
  return (
    <article className={clsx("rounded-sm border bg-white p-3.5 text-sm", job.overdue ? "border-danger/60" : "border-line")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium">{job.product}</div>
          <div className="text-xs text-stone">{job.size} · {job.color}{job.quantity > 1 && <> · <b className="text-ink">×{job.quantity}</b></>}</div>
        </div>
        {job.overdue ? <StatusBadge status="late" label="Late" tone="danger" /> : !job.paid ? <StatusBadge status="awaiting_payment" label="Unpaid" /> : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone">
        <Link href={`/admin/orders/${job.orderId}`} className="font-mono text-ink underline-offset-2 hover:underline">{job.orderNumber}</Link>
        <span>{job.customer}</span>
      </div>
      <div className={clsx("mt-1 text-xs", job.overdue ? "text-danger" : job.daysLeft <= 3 ? "text-gold-deep" : "text-stone")}>
        Due {job.estimatedCompletionLabel}{job.overdue ? ` · ${-job.daysLeft} day${job.daysLeft === -1 ? "" : "s"} late` : job.daysLeft === 0 ? " · today" : ` · in ${job.daysLeft} day${job.daysLeft === 1 ? "" : "s"}`}
        <span className="text-mist"> · {job.weekLabel}</span>
      </div>
      {job.assignedTo && <div className="mt-1 text-xs">👤 {job.assignedTo}</div>}
      {job.measurements.length > 0 && (
        <div className="mt-2 rounded-sm bg-porcelain px-2 py-1.5 text-xs">
          <span className="text-[10px] uppercase tracking-[0.14em] text-gold-deep">Custom measurements</span>
          <div>{job.measurements.map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(" · ")}</div>
        </div>
      )}

      {job.paid && next && (
        <ActionForm action={setJobStatus} className="mt-3">
          {(state) => (
            <>
              <input type="hidden" name="job_id" value={job.id} />
              <input type="hidden" name="status" value={next.value} />
              <Submit variant="secondary" className="h-8 w-full text-[11px]" pendingLabel="Moving…">Move to {next.label} →</Submit>
              <Result state={state} className="mt-1 text-xs" />
            </>
          )}
        </ActionForm>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} className="mt-2 text-xs text-stone underline-offset-2 hover:text-ink hover:underline">
        {open ? "Close" : "Details, notes & stage"}
      </button>

      {open && (
        <div className="mt-3 space-y-4 border-t border-line pt-3">
          {job.paid && (
            <ActionForm action={setJobStatus}>
              {(state) => (
                <>
                  <input type="hidden" name="job_id" value={job.id} />
                  <label className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">Stage</label>
                  <select name="status" defaultValue={job.status} className={clsx(ui.select, "h-9")}>
                    {STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                  <input name="note" placeholder="Note for the history (optional)" className={clsx(ui.input, "mt-2 h-9")} />
                  <div className="mt-2 flex items-center gap-2"><Submit className="h-8 text-[11px]">Set stage</Submit><Result state={state} className="text-xs" /></div>
                </>
              )}
            </ActionForm>
          )}
          <ActionForm action={updateJob}>
            {(state) => (
              <>
                <input type="hidden" name="job_id" value={job.id} />
                <label className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-stone">Assigned to</label>
                <input name="assigned_to" defaultValue={job.assignedTo} placeholder="Seamstress / team" className={clsx(ui.input, "h-9")} />
                <label className="mb-1 mt-2 block text-[11px] uppercase tracking-[0.14em] text-stone">Production notes</label>
                <textarea name="production_notes" defaultValue={job.notes} rows={4} className={clsx(ui.textarea, "text-xs")} />
                <div className="mt-2 flex items-center gap-2"><Submit variant="secondary" className="h-8 text-[11px]">Save</Submit><Result state={state} className="text-xs" /></div>
              </>
            )}
          </ActionForm>
        </div>
      )}
    </article>
  );
}
