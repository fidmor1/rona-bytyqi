"use client";
import { useState } from "react";
import clsx from "clsx";
import { bulkStock, type BulkRow } from "@/app/admin/(panel)/inventory/actions";
import { Card, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

export function BulkStockForm() {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<{ rows: BulkRow[]; bad: string[] } | null>(null);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="1 · Paste">
        <ActionForm action={bulkStock} onResult={(r) => r?.ok && setPreview(r.data as { rows: BulkRow[]; bad: string[] })}>
          {(state) => (
            <>
              <input type="hidden" name="intent" value="preview" />
              <textarea name="data" value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }} rows={14}
                placeholder={"SKU,count\nRB-AURORA-S-BLA,3\nRB-AURORA-M-BLA,2"} className={clsx(ui.textarea, "font-mono text-xs")} />
              <div className="mt-3 flex items-center gap-3"><Submit variant="secondary" pendingLabel="Checking…">Preview</Submit><Result state={state} /></div>
            </>
          )}
        </ActionForm>
      </Card>
      <Card title="2 · Check and apply">
        {!preview ? <p className="text-sm text-stone">The preview appears here.</p> : (
          <ActionForm action={bulkStock} onResult={(r) => r?.ok && setPreview(r.data as { rows: BulkRow[]; bad: string[] })}>
            {(state) => (
              <>
                <input type="hidden" name="intent" value="apply" />
                <input type="hidden" name="data" value={text} />
                {preview.bad.length > 0 && <p className="mb-2 text-sm text-danger">Ignored lines: {preview.bad.join(" | ")}</p>}
                <div className="-mx-5 max-h-[420px] overflow-y-auto">
                  <table className={ui.table}>
                    <thead><tr><th className={ui.th}>SKU</th><th className={ui.th}>Item</th><th className={clsx(ui.th, "text-right")}>Now</th><th className={clsx(ui.th, "text-right")}>New</th><th className={ui.th} /></tr></thead>
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.sku} className={clsx(r.problem && "bg-[#fbecea]")}>
                          <td className={clsx(ui.td, "font-mono text-xs")}>{r.sku}</td>
                          <td className={clsx(ui.td, "text-xs")}>{r.name ?? "—"}</td>
                          <td className={clsx(ui.td, "text-right tabular-nums")}>{r.current ?? "—"}</td>
                          <td className={clsx(ui.td, "text-right font-medium tabular-nums")}>{r.count}</td>
                          <td className={clsx(ui.td, "text-xs", r.problem ? "text-danger" : "text-stone")}>{r.problem ?? (r.current === r.count ? "No change" : "")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <input name="note" placeholder="Note (e.g. December stock-take)" className={clsx(ui.input, "mt-4")} />
                <div className="mt-3 flex items-center gap-3">
                  <Submit pendingLabel="Applying…">Apply {preview.rows.filter((r) => !r.problem && r.current !== r.count).length} changes</Submit>
                  <Result state={state} />
                </div>
              </>
            )}
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
