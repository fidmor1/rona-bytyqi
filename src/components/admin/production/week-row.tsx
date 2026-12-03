"use client";
import clsx from "clsx";
import { saveWeek } from "@/app/admin/(panel)/production/actions";
import { ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

export interface WeekView {
  weekStart: string;
  label: string;
  range: string;
  used: number;
  override: number | null;
  effective: number;
  note: string;
  daysOff: string[];
  isCurrent: boolean;
}

export function WeekRow({ w, defaultCapacity }: { w: WeekView; defaultCapacity: number | null }) {
  const pct = w.effective > 0 ? Math.min(100, Math.round((w.used / w.effective) * 100)) : w.used > 0 ? 100 : 0;
  const full = w.effective > 0 ? w.used >= w.effective : true;
  return (
    <ActionForm action={saveWeek} className={clsx("grid gap-3 border-b border-line/70 px-4 py-3 text-sm lg:grid-cols-[150px_1fr_130px_1fr_auto] lg:items-center", w.isCurrent && "bg-porcelain")}>
      {(state) => (
        <>
          <input type="hidden" name="week_start" value={w.weekStart} />
          <div>
            <div className="font-medium">{w.label}{w.isCurrent && <span className="ml-2 text-[10px] uppercase tracking-[0.14em] text-gold-deep">This week</span>}</div>
            <div className="text-xs text-stone">{w.range}</div>
            {w.daysOff.length > 0 && <div className="text-xs text-gold-deep">Days off: {w.daysOff.join(", ")}</div>}
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs"><span>{w.used} booked</span><span className={clsx(full ? "text-danger" : "text-stone")}>{w.effective > 0 ? `${Math.max(0, w.effective - w.used)} free of ${w.effective}` : "No capacity"}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-line"><div className={clsx("h-full", pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-gold" : "bg-ink")} style={{ width: `${pct}%` }} /></div>
          </div>
          <div>
            <input name="capacity_units" type="number" min={0} inputMode="numeric" defaultValue={w.override ?? ""} placeholder={defaultCapacity != null ? `Default ${defaultCapacity}` : "Not set"} className={clsx(ui.input, "h-9")} aria-label="Capacity this week" />
          </div>
          <input name="note" defaultValue={w.note} placeholder="Note (e.g. studio closed, extra help)" className={clsx(ui.input, "h-9")} />
          <div className="flex items-center gap-2"><Submit variant="secondary" className="h-9 text-[11px]">Save</Submit><Result state={state} className="text-xs" /></div>
        </>
      )}
    </ActionForm>
  );
}
