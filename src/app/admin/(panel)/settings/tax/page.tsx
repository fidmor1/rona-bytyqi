import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Notice, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionButton, ActionForm } from "@/lib/admin/b-form";
import { centsToInput } from "@/lib/admin/b-common";
import { countryName, fmtDateTime } from "@/lib/admin/b-format";
import { SettingsTabs } from "@/components/admin/settings/tabs";
import type { TaxRule } from "@/lib/types";
import { deleteCountryRate, saveCountryRate, saveTaxRule } from "./actions";

export const metadata = { title: "Tax & duties" };

type Rule = TaxRule & { reviewed_note: string | null };

const Check = ({ name, label, on, hint }: { name: string; label: string; on: boolean; hint?: string }) => (
  <label className="flex items-start gap-2 text-sm">
    <input type="checkbox" name={name} defaultChecked={on} className={`${ui.checkbox} mt-0.5`} />
    <span>{label}{hint && <span className="block text-xs text-stone">{hint}</span>}</span>
  </label>
);

function RuleForm({ r }: { r?: Rule }) {
  const pct = (v: number | string | null | undefined) => (v == null ? "" : String(Number(v)));
  return (
    <ActionForm action={saveTaxRule} submitLabel={r ? "Save rule" : "Create rule"} resetOnSuccess={!r} confirm={r?.is_active ? "This rule is live at checkout. Save these changes?" : undefined}>
      {r && <input type="hidden" name="ruleId" value={r.id} />}
      <div className="grid gap-4 sm:grid-cols-3">
        {!r && <Field label="Code" hint="e.g. EU_IOSS"><input name="code" className={ui.input} /></Field>}
        <Field label="Name"><input name="name" defaultValue={r?.name ?? ""} className={ui.input} /></Field>
        <Field label="Type">
          <select name="scope" defaultValue={r?.scope ?? "export"} className={ui.select}>
            <option value="domestic">Domestic sale (Kosovo VAT)</option>
            <option value="export">Export</option>
          </select>
        </Field>
        <Field label="Default incoterm" hint="A shipping method can override this">
          <select name="incoterm" defaultValue={r?.incoterm ?? "DAP"} className={ui.select}>
            <option value="DAP">DAP — customer pays import charges on delivery</option>
            <option value="DDP">DDP — you collect duty and VAT at checkout</option>
          </select>
        </Field>
        <Field label="Order" hint="First matching active rule wins"><input name="sortOrder" inputMode="numeric" defaultValue={r?.sort_order ?? 0} className={ui.input} /></Field>
      </div>
      <Field label="Countries" hint="2-letter codes separated by commas. Leave empty only for the rest-of-world rule.">
        <textarea name="countries" rows={2} defaultValue={r?.countries?.join(", ") ?? ""} className={ui.textarea} />
      </Field>
      <Check name="isFallback" label="Rest-of-world rule (applies to every country not covered by another active rule)" on={r?.is_fallback ?? false} />

      <fieldset className="rounded-sm border border-line p-4">
        <legend className="px-1 text-[11px] uppercase tracking-[0.14em] text-stone">VAT</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="VAT rate %" hint="Single rate for all countries in this rule"><input name="vatRate" inputMode="decimal" defaultValue={pct(r?.vat_rate_percent)} className={ui.input} /></Field>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Check name="useCountryRates" label="Use each country's own VAT rate (table below)" on={r?.use_country_vat_rates ?? false} />
          <Check name="pricesIncludeVat" label="Shop prices already include this VAT" hint="Domestic rules only" on={r?.prices_include_vat ?? false} />
          <Check name="vatOnShipping" label="VAT also applies to shipping" on={r?.vat_applies_to_shipping ?? true} />
        </div>
      </fieldset>

      <fieldset className="rounded-sm border border-line p-4">
        <legend className="px-1 text-[11px] uppercase tracking-[0.14em] text-stone">Customs duty (DDP only)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Duty rate %"><input name="dutyRate" inputMode="decimal" defaultValue={pct(r?.duty_rate_percent)} className={ui.input} /></Field>
          <Field label="No duty up to (EUR)" hint="Goods value; empty = always"><input name="dutyDeMinimis" inputMode="decimal" defaultValue={centsToInput(r?.duty_de_minimis_cents)} className={ui.input} /></Field>
        </div>
        <div className="mt-3"><Check name="dutyOnShipping" label="Duty also applies to shipping" on={r?.duty_applies_to_shipping ?? false} /></div>
      </fieldset>

      <fieldset className="rounded-sm border border-line p-4">
        <legend className="px-1 text-[11px] uppercase tracking-[0.14em] text-stone">EU IOSS</legend>
        <p className="mb-3 text-xs text-stone">
          With IOSS, EU VAT is collected at checkout for parcels up to the threshold (currently 150 EUR of goods), so the customer pays nothing on delivery.
          As a non-EU seller you need an IOSS intermediary. Your IOSS number is printed on the commercial invoice.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="IOSS number"><input name="iossNumber" defaultValue={r?.ioss_number ?? ""} placeholder="IM…" className={ui.input} /></Field>
          <Field label="Threshold (EUR)"><input name="iossThreshold" inputMode="decimal" defaultValue={centsToInput(r?.ioss_threshold_cents ?? 15000)} className={ui.input} /></Field>
        </div>
        <div className="mt-3"><Check name="iossEnabled" label="Collect EU VAT under IOSS" on={r?.ioss_enabled ?? false} /></div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Notice at checkout (English)"><textarea name="notice_en" rows={2} defaultValue={r?.customer_notice?.en ?? ""} className={ui.textarea} /></Field>
        <Field label="Notice at checkout (Albanian)"><textarea name="notice_sq" rows={2} defaultValue={r?.customer_notice?.sq ?? ""} className={ui.textarea} /></Field>
      </div>

      <div className="rounded-sm border border-gold bg-[#fbf3e3] p-4">
        <Check name="isActive" label="Active — use this rule at checkout" on={r?.is_active ?? false} />
        <div className="mt-3">
          <Field label="Review note (required to activate or to change an active rule)" hint="Who confirmed these rates, and when. Saved with your name.">
            <textarea name="reviewNote" rows={2} placeholder="Checked with our accountant on …" className={ui.textarea} />
          </Field>
        </div>
        {r?.reviewed_at && <p className="mt-2 text-xs text-stone">Last reviewed {fmtDateTime(r.reviewed_at)}: {r.reviewed_note}</p>}
      </div>
    </ActionForm>
  );
}

export default async function TaxPage() {
  await requireAdmin("settings");
  const db = await createClient();
  const [{ data: ruleRows }, { data: rateRows }] = await Promise.all([
    db.from("tax_rules").select("*").order("sort_order"),
    db.from("tax_country_rates").select("*").order("country"),
  ]);
  const rules = (ruleRows ?? []) as Rule[];
  const rates = rateRows ?? [];
  const active = rules.filter((r) => r.is_active);
  const seen = new Map<string, string>();
  const overlaps: string[] = [];
  for (const r of active) for (const c of r.countries) {
    if (seen.has(c)) overlaps.push(`${c} (${seen.get(c)} and ${r.code})`);
    else seen.set(c, r.code);
  }

  return (
    <div className="max-w-5xl">
      <PageHeader title="Settings" />
      <SettingsTabs active="tax" />

      <div className="mb-8 space-y-3">
        <div className="rounded-sm border-2 border-danger/50 bg-[#fbecea] p-5 text-sm text-charcoal">
          <p className="mb-2 font-medium text-danger">Have these rules checked by a tax adviser before activating them.</p>
          <p>
            Tax rates here are charged to customers and printed on invoices. Nothing is pre-filled: every rule starts <strong>inactive</strong> with no rates.
            While a rule is inactive, checkout charges no VAT or duty for those countries and shows its delivery notice (DAP: the customer pays import charges on arrival).
            Kosovo VAT, EU import VAT/IOSS, UK, Swiss and US import rules all differ and change over time.
          </p>
        </div>
        {active.length === 0 && <Notice tone="warn">No tax rule is active. Orders are taken without VAT or duty.</Notice>}
        {overlaps.length > 0 && <Notice tone="warn">These countries are in more than one active rule — the rule with the lower order number is used: {overlaps.join(", ")}.</Notice>}
      </div>

      <div className="space-y-4">
        {rules.map((r) => (
          <details key={r.id} className="rounded-sm border border-line bg-white">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-5 py-4">
              <span>
                <span className="font-medium">{r.name}</span> <span className="text-xs text-stone">{r.code}</span>
                <span className="block text-xs text-stone">
                  {r.is_fallback ? "All other countries" : r.countries.slice(0, 8).map((c) => countryName(c)).join(", ")}{r.countries.length > 8 ? ` +${r.countries.length - 8} more` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-stone">{r.ioss_enabled ? "IOSS" : r.incoterm}{r.vat_rate_percent != null ? ` · VAT ${Number(r.vat_rate_percent)}%` : r.use_country_vat_rates ? " · country VAT" : ""}{r.duty_rate_percent != null ? ` · duty ${Number(r.duty_rate_percent)}%` : ""}</span>
                {r.is_active && !r.reviewed_at && <StatusBadge status="warn" label="Not reviewed" tone="danger" />}
                <StatusBadge status={r.is_active ? "active" : "inactive"} />
              </span>
            </summary>
            <div className="border-t border-line p-5"><RuleForm r={r} /></div>
          </details>
        ))}
        <details className="rounded-sm border border-dashed border-line bg-white">
          <summary className="cursor-pointer px-5 py-4 text-sm font-medium">+ New tax rule</summary>
          <div className="border-t border-line p-5"><RuleForm /></div>
        </details>
      </div>

      <div className="mt-10">
        <Card title="VAT rates by country">
          <p className="mb-4 text-sm text-stone">Used by rules with “use each country&apos;s own VAT rate” (for example EU IOSS). Record where each rate comes from.</p>
          {rates.length > 0 && (
            <div className="mb-6 overflow-x-auto">
              <table className={ui.table}>
                <thead><tr><th className={ui.th}>Country</th><th className={ui.th}>Standard VAT</th><th className={ui.th}>Source</th><th className={ui.th}>Updated</th><th className={ui.th} /></tr></thead>
                <tbody>
                  {rates.map((x) => (
                    <tr key={x.country}>
                      <td className={ui.td}>{countryName(x.country)}</td>
                      <td className={ui.td}>{Number(x.vat_rate_percent)}%</td>
                      <td className={ui.td}>{x.source ?? "—"}</td>
                      <td className={ui.td}>{fmtDateTime(x.updated_at)}</td>
                      <td className={ui.td}><ActionButton action={deleteCountryRate} fields={{ country: x.country }} label="Remove" className="text-xs text-danger hover:underline" confirm={`Remove the VAT rate for ${x.country}?`} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ActionForm action={saveCountryRate} submitLabel="Save rate" resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Country code"><input name="country" maxLength={2} className={`${ui.input} uppercase`} placeholder="DE" /></Field>
              <Field label="Standard VAT %"><input name="rate" inputMode="decimal" className={ui.input} /></Field>
              <Field label="Source"><input name="source" className={ui.input} placeholder="Accountant / official source + date" /></Field>
            </div>
            <p className="text-xs text-stone">Saving an existing country replaces its rate.</p>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
