import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Notice, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionButton, ActionForm } from "@/lib/admin/b-form";
import { centsToInput } from "@/lib/admin/b-common";
import { countryName, money2 } from "@/lib/admin/b-format";
import { CARRIERS } from "@/lib/shipping/carriers";
import { WeightTiersEditor } from "@/components/admin/shipping/weight-tiers";
import type { ShippingMethod, ShippingZone } from "@/lib/types";
import { deleteMethod, saveMethod, saveZone } from "./actions";

export const metadata = { title: "Shipping" };

function MethodForm({ zoneId, m }: { zoneId: string; m?: ShippingMethod }) {
  return (
    <ActionForm action={saveMethod} submitLabel={m ? "Save method" : "Add method"} resetOnSuccess={!m}>
      <input type="hidden" name="zoneId" value={zoneId} />
      {m && <input type="hidden" name="methodId" value={m.id} />}
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Code" hint="standard / express">
          <input name="code" defaultValue={m?.code ?? ""} className={ui.input} />
        </Field>
        <Field label="Carrier">
          <select name="carrier" defaultValue={m?.carrier ?? "dhl"} className={ui.select}>
            {CARRIERS.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Name (English)">
          <input name="name_en" defaultValue={m?.name?.en ?? ""} placeholder="Express delivery" className={ui.input} />
        </Field>
        <Field label="Name (Albanian)">
          <input name="name_sq" defaultValue={m?.name?.sq ?? ""} placeholder="Dërgesë ekspres" className={ui.input} />
        </Field>
        <Field label="Flat price (EUR)" hint="Used when no weight tier applies">
          <input name="price" inputMode="decimal" defaultValue={centsToInput(m?.price_cents)} className={ui.input} />
        </Field>
        <Field label="Free above (EUR)" hint="Order value after discount; empty = never free">
          <input name="freeOver" inputMode="decimal" defaultValue={centsToInput(m?.free_over_cents)} className={ui.input} />
        </Field>
        <Field label="Delivery days (min)">
          <input name="minDays" inputMode="numeric" defaultValue={m?.min_delivery_days ?? ""} className={ui.input} />
        </Field>
        <Field label="Delivery days (max)">
          <input name="maxDays" inputMode="numeric" defaultValue={m?.max_delivery_days ?? ""} className={ui.input} />
        </Field>
        <Field label="Incoterm" hint="Empty = zone default">
          <select name="incoterm" defaultValue={m?.incoterm ?? ""} className={ui.select}>
            <option value="">Zone default</option>
            <option value="DAP">DAP</option>
            <option value="DDP">DDP</option>
          </select>
        </Field>
        <Field label="Display order">
          <input name="sortOrder" inputMode="numeric" defaultValue={m?.sort_order ?? 0} className={ui.input} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={m?.is_active ?? true} className={ui.checkbox} /> Active
        </label>
      </div>
      <div className="mt-4">
        <Field label="Weight-based prices (optional)" hint="The first tier whose weight is at or above the parcel weight is used. Heavier parcels than the last tier use the flat price.">
          <WeightTiersEditor initial={m?.weight_tiers ?? []} />
        </Field>
      </div>
    </ActionForm>
  );
}

function ZoneForm({ z }: { z?: ShippingZone }) {
  return (
    <ActionForm action={saveZone} submitLabel={z ? "Save zone" : "Create zone"} className="mt-4" resetOnSuccess={!z}>
      {z && <input type="hidden" name="zoneId" value={z.id} />}
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Name">
          <input name="name" defaultValue={z?.name ?? ""} className={ui.input} />
        </Field>
        {!z && (
          <Field label="Code" hint="e.g. BALKANS">
            <input name="code" className={ui.input} />
          </Field>
        )}
        <Field label="Default incoterm" hint="DAP: customer pays import charges. DDP: you prepay them.">
          <select name="defaultIncoterm" defaultValue={z?.default_incoterm ?? "DAP"} className={ui.select}>
            <option value="DAP">DAP</option>
            <option value="DDP">DDP</option>
          </select>
        </Field>
        <Field label="Display order">
          <input name="sortOrder" inputMode="numeric" defaultValue={z?.sort_order ?? 0} className={ui.input} />
        </Field>
      </div>
      <div className="mt-4">
        <Field label="Countries (ISO codes)" hint="Separated by commas or spaces, e.g. MK, ME, RS. Kosovo is XK. Leave empty for the rest-of-world zone.">
          <textarea name="countries" defaultValue={z?.countries?.join(", ") ?? ""} className={ui.textarea} rows={2} />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isActive" defaultChecked={z?.is_active ?? true} className={ui.checkbox} /> Active
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isRestOfWorld" defaultChecked={z?.is_rest_of_world ?? false} className={ui.checkbox} /> Rest of world (every country not in another zone)
        </label>
      </div>
    </ActionForm>
  );
}

export default async function ShippingPage() {
  await requireAdmin("shipping");
  const db = await createClient();
  const [{ data: zoneRows }, { data: methodRows }] = await Promise.all([
    db.from("shipping_zones").select("*").order("sort_order"),
    db.from("shipping_methods").select("*").order("sort_order"),
  ]);
  const zones = (zoneRows ?? []) as ShippingZone[];
  const methods = (methodRows ?? []) as ShippingMethod[];
  const priced = (m: ShippingMethod) => m.is_active && (m.price_cents != null || (m.weight_tiers ?? []).length > 0);
  const zonesWithout = zones.filter((z) => z.is_active && !methods.some((m) => m.zone_id === z.id && priced(m)));
  const hasRow = zones.some((z) => z.is_rest_of_world && z.is_active);

  return (
    <div className="max-w-5xl">
      <PageHeader title="Shipping" description="All orders ship from Kosovo. Delivery prices and delivery times shown at checkout come only from what you enter here." />
      <div className="mb-8 space-y-3">
        <Notice>
          Enter the prices from your courier contract (DHL, FedEx/TNT, UPS or a local partner). Nothing is estimated automatically.
          A country without an active, priced method <strong>cannot check out</strong>. If a product has no weight, only flat prices apply.
        </Notice>
        {zonesWithout.length > 0 && (
          <Notice tone="warn">
            Customers in these zones cannot order yet because there is no active, priced method: <strong>{zonesWithout.map((z) => z.name).join(", ")}</strong>.
          </Notice>
        )}
        {!hasRow && <Notice tone="warn">There is no active “rest of world” zone, so countries not listed below cannot check out.</Notice>}
      </div>

      <div className="space-y-8">
        {zones.map((z) => {
          const zm = methods.filter((m) => m.zone_id === z.id);
          return (
            <Card
              key={z.id}
              title={
                <span className="flex flex-wrap items-center gap-3">
                  {z.name}
                  <StatusBadge status={z.is_active ? "active" : "inactive"} />
                  <span className="font-normal normal-case tracking-normal text-stone">Default {z.default_incoterm}</span>
                </span>
              }
            >
              <p className="mb-4 text-sm text-stone">
                {z.is_rest_of_world ? "Every country not listed in another zone." : (z.countries ?? []).map((c) => countryName(c)).join(", ")}
              </p>
              {zm.length === 0 && <p className="mb-4 text-sm text-stone">No shipping methods yet.</p>}
              {zm.length > 0 && (
                <div className="mb-4 space-y-2">
                  {zm.map((m) => (
                    <details key={m.id} className="rounded-sm border border-line">
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                        <span>
                          <strong>{m.name?.en || m.code}</strong> · {CARRIERS.find((c) => c.id === m.carrier)?.name ?? m.carrier}
                          {m.incoterm ? ` · ${m.incoterm}` : ""}
                        </span>
                        <span className="flex flex-wrap items-center gap-2 text-stone">
                          {m.price_cents != null ? money2(m.price_cents, "EUR") : "weight-based only"}
                          {(m.weight_tiers ?? []).length ? ` · ${m.weight_tiers.length} weight tier(s)` : ""}
                          {m.free_over_cents != null ? ` · free over ${money2(m.free_over_cents, "EUR")}` : ""}
                          {m.min_delivery_days != null ? ` · ${m.min_delivery_days}–${m.max_delivery_days ?? m.min_delivery_days} days` : " · no delivery estimate"}
                          <StatusBadge status={m.is_active ? "active" : "inactive"} />
                        </span>
                      </summary>
                      <div className="border-t border-line p-4">
                        <MethodForm zoneId={z.id} m={m} />
                        <div className="mt-4 border-t border-line pt-3">
                          <ActionButton action={deleteMethod} fields={{ methodId: m.id }} label="Delete method" className={ui.btnDanger} confirm="Delete this shipping method? Customers will no longer see it." />
                        </div>
                      </div>
                    </details>
                  ))}
                </div>
              )}
              <details className="rounded-sm border border-dashed border-line">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium">+ Add shipping method</summary>
                <div className="border-t border-line p-4">
                  <MethodForm zoneId={z.id} />
                </div>
              </details>
              <details className="mt-4">
                <summary className="cursor-pointer text-xs uppercase tracking-[0.12em] text-stone hover:text-ink">Edit zone</summary>
                <ZoneForm z={z} />
              </details>
            </Card>
          );
        })}

        <Card title="New zone">
          <ZoneForm />
        </Card>

        <Card title="Courier integrations">
          <p className="mb-3 text-sm text-stone">
            Live rates and label printing are not connected yet. Create labels in the courier&apos;s own portal, then add the tracking number on the order page — the customer is e-mailed automatically.
          </p>
          <ul className="divide-y divide-line text-sm">
            {CARRIERS.map((c) => {
              const configured = c.apiEnv.length > 0 && c.apiEnv.every((k) => Boolean(process.env[k]));
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{c.name}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-stone">
                    {c.apiEnv.length === 0 ? (
                      <StatusBadge status="manual" label="Manual tracking only" tone="neutral" />
                    ) : (
                      <StatusBadge status={configured ? "active" : "inactive"} label={configured ? "Credentials present" : "Credentials not set"} />
                    )}
                    <StatusBadge status={c.apiImplemented ? "active" : "inactive"} label={c.apiImplemented ? "API connected" : "API not built"} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}
