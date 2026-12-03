import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Notice, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { fmtDateTime } from "@/lib/admin/b-format";
import { SettingsTabs } from "@/components/admin/settings/tabs";
import { SUPPORTED_CURRENCIES as SUPPORTED } from "@/lib/admin/b-currencies";
import { saveCurrencySettings, saveRate, syncRates } from "./actions";

export const metadata = { title: "Currencies" };

export default async function CurrenciesPage() {
  await requireAdmin("settings");
  const db = await createClient();
  const [{ data: setting }, { data: rates }] = await Promise.all([
    db.from("store_settings").select("value").eq("key", "currencies").maybeSingle(),
    db.from("exchange_rates").select("*").order("currency"),
  ]);
  const cfg = (setting?.value ?? {}) as { display?: string[]; auto_convert?: boolean };
  const display = cfg.display ?? ["EUR"];
  const rateMap = new Map((rates ?? []).map((r) => [r.currency as string, r]));
  const missing = display.filter((c) => c !== "EUR" && !rateMap.has(c));
  const stale = (rates ?? []).filter((r) => !r.is_manual && Date.now() - new Date(r.updated_at).getTime() > 4 * 86400000);
  const shown = [...new Set([...display.filter((c) => c !== "EUR"), ...(rates ?? []).map((r) => r.currency as string)])].sort();

  return (
    <div className="max-w-4xl">
      <PageHeader title="Settings" />
      <SettingsTabs active="currencies" />
      <div className="space-y-8">
        <Notice>
          Prices are set in <strong>EUR</strong>. Other currencies are shown for convenience only, converted with these rates. The currency actually charged is
          set per payment method (Payments → Methods) and shown clearly at checkout.
        </Notice>
        {missing.length > 0 && <Notice tone="warn">No exchange rate yet for {missing.join(", ")} — these are hidden in the shop until you sync or enter a rate.</Notice>}
        {stale.length > 0 && <Notice tone="warn">Rates for {stale.map((r) => r.currency).join(", ")} are more than 4 days old. Sync now, or check that the daily scheduled sync is running.</Notice>}

        <Card title="Currencies shown in the shop">
          <ActionForm action={saveCurrencySettings} submitLabel="Save">
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <label className="flex items-center gap-2 text-stone"><input type="checkbox" checked disabled className={ui.checkbox} /> EUR (base)</label>
              {SUPPORTED.map((c) => (
                <label key={c} className="flex items-center gap-2"><input type="checkbox" name="display" value={c} defaultChecked={display.includes(c)} className={ui.checkbox} /> {c}</label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="auto_convert" defaultChecked={cfg.auto_convert ?? true} className={ui.checkbox} /> Let customers switch the displayed currency</label>
          </ActionForm>
        </Card>

        <Card
          title="Exchange rates (1 EUR =)"
          actions={
            <ActionForm action={syncRates} submitLabel="Sync from ECB now" pendingLabel="Syncing…" submitClassName={ui.btnSecondary} className="space-y-1">
              <span className="hidden" />
            </ActionForm>
          }
        >
          {shown.length === 0 ? (
            <p className="text-sm text-stone">No rates yet. Choose currencies above, then sync from the European Central Bank.</p>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((c) => {
                const r = rateMap.get(c);
                return (
                  <li key={c} className="py-3">
                    <ActionForm action={saveRate} submitLabel="Save" submitClassName={ui.btnSecondary} className="flex flex-wrap items-center gap-3 [&>*]:mt-0!">
                      <input type="hidden" name="currency" value={c} />
                      <span className="w-12 font-medium">{c}</span>
                      <input name="rate" defaultValue={r ? Number(r.rate).toString() : ""} inputMode="decimal" className={`${ui.input} w-32`} aria-label={`Rate for ${c}`} />
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isManual" defaultChecked={r?.is_manual ?? true} className={ui.checkbox} /> Manual (lock)</label>
                      <span className="text-xs text-stone">
                        {r ? <><StatusBadge status={r.is_manual ? "warn" : "active"} label={r.is_manual ? "Manual" : "ECB"} tone={r.is_manual ? "warn" : "ok"} /> {fmtDateTime(r.updated_at)}</> : "No rate"}
                      </span>
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-stone">Untick “Manual” and save to let the daily ECB sync update that currency again.</p>
        </Card>
      </div>
    </div>
  );
}
