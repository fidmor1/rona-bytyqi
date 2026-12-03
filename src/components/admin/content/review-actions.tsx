"use client";
import { deleteReview, moderateReview } from "@/app/admin/(panel)/content/actions";
import { ActionForm, Result } from "@/components/admin/products/form-kit";
import { ui } from "@/components/admin/ui";

export function ReviewActions({ id, status, featured, canDelete }: { id: string; status: string; featured: boolean; canDelete: boolean }) {
  const ops: [string, string, string][] = [];
  if (status !== "approved") ops.push(["approve", "Publish", ui.btnPrimary]);
  if (status !== "rejected") ops.push(["reject", "Hide", ui.btnSecondary]);
  ops.push(featured ? ["unfeature", "Remove from homepage", ui.btnSecondary] : ["feature", "Show on homepage", ui.btnSecondary]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ActionForm action={moderateReview} className="flex flex-wrap items-center gap-2">
        {(state, pending) => (
          <>
            <input type="hidden" name="id" value={id} />
            {ops.map(([op, label, cls]) => <button key={op} name="op" value={op} disabled={pending} className={`${cls} h-8 text-[11px]`}>{label}</button>)}
            <Result state={state} className="text-xs" />
          </>
        )}
      </ActionForm>
      {canDelete && (
        <ActionForm action={deleteReview} confirm="Delete this review permanently? Hiding it is usually enough.">
          {(state) => (<><input type="hidden" name="id" value={id} /><button className="text-xs text-stone hover:text-danger" title={state?.error}>Delete</button></>)}
        </ActionForm>
      )}
    </div>
  );
}
