"use client";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import clsx from "clsx";
import { ui } from "@/components/admin/ui";
import type { ActionState } from "@/lib/admin/b-types";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * Form wrapper for admin server actions: shows pending state, success and
 * error messages, optional confirmation prompt and reset on success.
 */
export function ActionForm({
  action, children, submitLabel = "Save", pendingLabel = "Saving…", className, confirm, resetOnSuccess,
  submitClassName, hideSubmit, footer,
}: {
  action: Action;
  children?: ReactNode;
  submitLabel?: string;
  pendingLabel?: string;
  className?: string;
  confirm?: string;
  resetOnSuccess?: boolean;
  submitClassName?: string;
  hideSubmit?: boolean;
  footer?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: false });
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      className={clsx("space-y-4", className)}
      onSubmit={(e) => {
        // Submit manually so React does not clear the fields automatically (keeps input when there is an error).
        e.preventDefault();
        if (pending) return;
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {state.ok && state.message && <p role="status" className="text-sm text-success">{state.message}</p>}
      {!hideSubmit && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className={submitClassName ?? ui.btnPrimary}>
            {pending ? pendingLabel : submitLabel}
          </button>
          {footer}
        </div>
      )}
    </form>
  );
}

/** Small inline form with a single button (e.g. "Mark answered"). */
export function ActionButton({ action, fields, label, className, confirm }: {
  action: Action; fields: Record<string, string>; label: string; className?: string; confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: false });
  return (
    <form action={formAction} className="inline" onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button type="submit" disabled={pending} className={className ?? ui.btnSecondary} title={state.error}>
        {pending ? "…" : label}
      </button>
      {state.error && <span className="ml-2 text-xs text-danger">{state.error}</span>}
    </form>
  );
}
