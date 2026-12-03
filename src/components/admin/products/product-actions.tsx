"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteProduct, duplicateProduct } from "@/app/admin/(panel)/products/actions";
import { changeStatus } from "@/app/admin/(panel)/products/actions";
import { ui } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/products/form-kit";

export function ProductActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {status !== "published" && (
          <ActionForm action={changeStatus} onResult={(r) => setMsg(r?.ok ? null : r?.error ?? null)}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="published" />
            <button className={ui.btnGold}>Publish</button>
          </ActionForm>
        )}
        {status === "published" && (
          <ActionForm action={changeStatus} onResult={(r) => setMsg(r?.ok ? null : r?.error ?? null)}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="unpublished" />
            <button className={ui.btnSecondary}>Unpublish</button>
          </ActionForm>
        )}
        <button disabled={pending} className={ui.btnSecondary} onClick={() => start(async () => {
          const r = await duplicateProduct(id);
          if (r.ok && r.data) router.push(`/admin/products/${r.data.id}`); else setMsg(r.error ?? "Could not duplicate.");
        })}>Duplicate</button>
        {status !== "archived" && (
          <ActionForm action={changeStatus} confirm="Archive this dress? It disappears from the shop; orders keep their history." onResult={(r) => setMsg(r?.ok ? null : r?.error ?? null)}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="archived" />
            <button className={ui.btnSecondary}>Archive</button>
          </ActionForm>
        )}
        <button disabled={pending} className={ui.btnDanger} onClick={() => {
          if (!window.confirm("Delete this dress permanently? This cannot be undone.")) return;
          start(async () => {
            const r = await deleteProduct(id);
            if (r.ok) router.push("/admin/products"); else setMsg(r.error ?? "Could not delete.");
          });
        }}>Delete</button>
      </div>
      {msg && <p className="max-w-md text-right text-sm text-danger">{msg}</p>}
    </div>
  );
}
