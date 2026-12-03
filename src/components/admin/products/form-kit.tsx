"use client";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import clsx from "clsx";
import { ui } from "@/components/admin/ui";

/* Client form helpers shared by the catalogue, inventory, production and content admin. */

export type FormResult = { ok: boolean; error?: string; message?: string; data?: unknown } | null;
export type FormAction = (prev: FormResult, form: FormData) => Promise<FormResult>;

export function ActionForm({
  action, children, className, resetOnSuccess, onResult, confirm, id,
}: {
  action: FormAction;
  children: ReactNode | ((state: FormResult, pending: boolean) => ReactNode);
  className?: string;
  resetOnSuccess?: boolean;
  onResult?: (r: FormResult) => void;
  confirm?: string;
  id?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const cb = useRef(onResult);
  cb.current = onResult;
  useEffect(() => {
    if (!state) return;
    if (state.ok && resetOnSuccess) ref.current?.reset();
    cb.current?.(state);
  }, [state, resetOnSuccess]);
  return (
    <form
      id={id}
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {typeof children === "function" ? children(state, pending) : children}
    </form>
  );
}

export function Result({ state, className }: { state: FormResult; className?: string }) {
  if (!state) return null;
  return (
    <p role="status" className={clsx("text-sm", state.ok ? "text-success" : "text-danger", className)}>
      {state.ok ? state.message ?? "Saved." : state.error}
    </p>
  );
}

export function Submit({ children, variant = "primary", className, name, value, pendingLabel }: {
  children: ReactNode; variant?: "primary" | "secondary" | "danger" | "gold"; className?: string; name?: string; value?: string; pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  const cls = { primary: ui.btnPrimary, secondary: ui.btnSecondary, danger: ui.btnDanger, gold: ui.btnGold }[variant];
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={clsx(cls, className)}>
      {pending ? pendingLabel ?? "Saving…" : children}
    </button>
  );
}

/** EN + SQ inputs side by side, posted as `${name}_en` / `${name}_sq`. */
export function I18nField({ name, label, value, multiline, rows = 4, required, hint, placeholder }: {
  name: string; label: string; value?: Record<string, string | undefined> | null; multiline?: boolean; rows?: number;
  required?: boolean; hint?: ReactNode; placeholder?: string;
}) {
  return (
    <div>
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">{label}</span>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["en", "sq"] as const).map((l) => (
          <div key={l} className="relative">
            <span className="pointer-events-none absolute right-2 top-2 text-[10px] font-medium uppercase text-mist">{l === "en" ? "English" : "Shqip"}</span>
            {multiline ? (
              <textarea name={`${name}_${l}`} defaultValue={value?.[l] ?? ""} rows={rows} required={required && l === "en"} placeholder={placeholder} className={clsx(ui.textarea, "pr-14")} />
            ) : (
              <input name={`${name}_${l}`} defaultValue={value?.[l] ?? ""} required={required && l === "en"} placeholder={placeholder} className={clsx(ui.input, "pr-14")} />
            )}
          </div>
        ))}
      </div>
      {hint && <span className="mt-1 block text-xs text-mist">{hint}</span>}
    </div>
  );
}

export function EuroInput({ name, defaultValue, placeholder, required }: { name: string; defaultValue?: string; placeholder?: string; required?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-stone">€</span>
      <input name={name} inputMode="decimal" defaultValue={defaultValue} placeholder={placeholder} required={required} className={clsx(ui.input, "pl-7 tabular-nums")} />
    </div>
  );
}

export function Check({ name, label, defaultChecked, hint }: { name: string; label: ReactNode; defaultChecked?: boolean; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className={clsx(ui.checkbox, "mt-0.5")} />
      <span>
        {label}
        {hint && <span className="block text-xs text-mist">{hint}</span>}
      </span>
    </label>
  );
}
