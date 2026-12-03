"use client";
import clsx from "clsx";
import { addNonWorkingDay, deleteNonWorkingDay, saveProductionSettings } from "@/app/admin/(panel)/production/actions";
import { Field, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";
import { WEEKDAYS } from "@/lib/admin/a-dates";

export function ProductionSettingsForm({ value }: { value: { weekly_capacity_units: number | null; booking_horizon_weeks: number; working_weekdays: number[] } }) {
  return (
    <ActionForm action={saveProductionSettings} className="space-y-5">
      {(state) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pieces per week" hint="How many made-to-order pieces the studio can finish in a normal week.">
              <input name="weekly_capacity_units" type="number" min={0} inputMode="numeric" defaultValue={value.weekly_capacity_units ?? ""} placeholder="e.g. 6" className={ui.input} />
            </Field>
            <Field label="Book up to (weeks ahead)" hint="Orders beyond this are refused at checkout instead of promising a far date.">
              <input name="booking_horizon_weeks" type="number" min={1} max={104} defaultValue={value.booking_horizon_weeks} className={ui.input} />
            </Field>
          </div>
          <Field label="Working days" hint="Used to calculate production and dispatch dates.">
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((d) => (
                <label key={d.n} className="cursor-pointer">
                  <input type="checkbox" name="working_weekdays" value={d.n} defaultChecked={value.working_weekdays.includes(d.n)} className="peer sr-only" />
                  <span className="inline-flex h-9 w-14 items-center justify-center rounded-sm border border-line text-sm peer-checked:border-ink peer-checked:bg-ink peer-checked:text-ivory">{d.label}</span>
                </label>
              ))}
            </div>
          </Field>
          <div className="flex items-center gap-3"><Submit>Save settings</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}

export function AddDaysOffForm() {
  return (
    <ActionForm action={addNonWorkingDay} resetOnSuccess className="grid gap-2 sm:grid-cols-[150px_150px_1fr_auto] sm:items-end">
      {(state) => (
        <>
          <Field label="From"><input type="date" name="day" required className={ui.input} /></Field>
          <Field label="To (optional)"><input type="date" name="to" className={ui.input} /></Field>
          <Field label="Reason"><input name="label" placeholder="e.g. Independence Day, studio holiday" className={ui.input} /></Field>
          <Submit variant="secondary">Add</Submit>
          <Result state={state} className="sm:col-span-4" />
        </>
      )}
    </ActionForm>
  );
}

export function RemoveDayButton({ day }: { day: string }) {
  return (
    <ActionForm action={deleteNonWorkingDay}>
      {(state) => (
        <>
          <input type="hidden" name="day" value={day} />
          <button className={clsx("text-xs text-stone hover:text-danger", state && !state.ok && "text-danger")} title={state?.error}>Remove</button>
        </>
      )}
    </ActionForm>
  );
}
