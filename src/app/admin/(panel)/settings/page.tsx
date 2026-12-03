import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Notice, PageHeader, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { SettingsTabs } from "@/components/admin/settings/tabs";
import { saveSettings } from "./actions";

export const metadata = { title: "Settings" };

/* eslint-disable @typescript-eslint/no-explicit-any */

function Section({ section, title, description, children }: { section: string; title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card title={title}>
      {description && <div className="mb-4 text-sm text-stone">{description}</div>}
      <ActionForm action={saveSettings} submitLabel={`Save ${title.toLowerCase()}`}>
        <input type="hidden" name="section" value={section} />
        {children}
      </ActionForm>
    </Card>
  );
}

const T = ({ name, label, v, hint, placeholder }: { name: string; label: string; v: any; hint?: string; placeholder?: string }) => (
  <Field label={label} hint={hint}><input name={name} defaultValue={v ?? ""} placeholder={placeholder} className={ui.input} /></Field>
);

export default async function SettingsPage() {
  await requireAdmin("settings");
  const db = await createClient();
  const { data } = await db.from("store_settings").select("key, value");
  const s = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? {}])) as Record<string, any>;
  const store = s.store ?? {};
  const legal = s.legal ?? {};
  const legalMissing = !legal.company_name || !legal.address_line1 || !legal.city;

  return (
    <div className="max-w-4xl">
      <PageHeader title="Settings" description="Only the store owner (super admin) can change these." />
      <SettingsTabs active="general" />
      <div className="space-y-8">
        <Section section="store" title="Store information" description="Shown in the footer, contact page and e-mails.">
          <div className="grid gap-4 sm:grid-cols-2">
            <T name="name" label="Store name" v={store.name} />
            <T name="origin_country" label="Ships from (country code)" v={store.origin_country ?? "XK"} hint="XK = Kosovo" />
            <T name="tagline_en" label="Tagline (English)" v={store.tagline?.en} />
            <T name="tagline_sq" label="Tagline (Albanian)" v={store.tagline?.sq} />
            <T name="support_email" label="Customer service e-mail" v={store.support_email} placeholder="hello@yourdomain.com" />
            <T name="phone" label="Phone" v={store.phone} placeholder="+383 …" />
            <T name="whatsapp" label="WhatsApp number" v={store.whatsapp} hint="International format, e.g. +38344123456" />
            <T name="instagram" label="Instagram handle" v={store.instagram} placeholder="ronabytyqi" />
          </div>
        </Section>

        <Section
          section="legal"
          title="Legal details"
          description={
            <>
              These appear on <strong>invoices, commercial invoices and credit notes</strong> and on legal pages. Enter them exactly as on your business registration certificate.
              Nothing is filled in for you — fields left empty show as “not set” on documents.
              {legalMissing && <div className="mt-3"><Notice tone="warn">Your company name and address are not set yet. Invoices will show “not set” until you complete them.</Notice></div>}
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <T name="company_name" label="Registered business name" v={legal.company_name} />
            <T name="registration_number" label="Business registration number" v={legal.registration_number} />
            <T name="fiscal_number" label="Fiscal number" v={legal.fiscal_number} />
            <T name="vat_number" label="VAT number" v={legal.vat_number} hint="Only if VAT-registered" />
            <T name="address_line1" label="Address" v={legal.address_line1} />
            <T name="address_line2" label="Address line 2" v={legal.address_line2} />
            <T name="city" label="City" v={legal.city} />
            <T name="postal_code" label="Postal code" v={legal.postal_code} />
            <T name="country" label="Country (code)" v={legal.country ?? "XK"} />
            <T name="eori_number" label="EORI / exporter number" v={legal.eori_number} hint="If you have one; printed on commercial invoices" />
          </div>
          <Field label="Bank details for invoices" hint="Bank name, IBAN, SWIFT/BIC — exactly as your bank gives them.">
            <textarea name="bank_details" rows={3} defaultValue={legal.bank_details ?? ""} className={ui.textarea} />
          </Field>
        </Section>

        <Section section="fulfilment" title="Dispatch times" description="Default time to prepare ready-to-ship orders before handing them to the courier. Made-to-order times are set per product and by production capacity.">
          <div className="grid gap-4 sm:grid-cols-2">
            <T name="dispatch_days_min" label="Working days (minimum)" v={s.fulfilment?.dispatch_days_min} />
            <T name="dispatch_days_max" label="Working days (maximum)" v={s.fulfilment?.dispatch_days_max} />
          </div>
          {s.fulfilment?.dispatch_days_min == null && <Notice tone="warn">Not set — the shop will not show a dispatch estimate for ready-to-ship dresses.</Notice>}
        </Section>

        <Section section="returns" title="Returns" description="Used on the returns form and shown to the team when reviewing a return. Your written returns policy is edited under Content.">
          <div className="grid gap-4 sm:grid-cols-2">
            <T name="window_days" label="Return window (days after delivery)" v={s.returns?.window_days} hint="Empty = not set" />
            <Field label="Made-to-order pieces returnable?">
              <select name="made_to_order_returnable" defaultValue={s.returns?.made_to_order_returnable === true ? "yes" : s.returns?.made_to_order_returnable === false ? "no" : ""} className={ui.select}>
                <option value="">Not decided yet</option>
                <option value="yes">Yes</option>
                <option value="no">No (except faults)</option>
              </select>
            </Field>
          </div>
          <p className="text-xs text-stone">Check consumer law for the countries you sell to (for example EU distance-selling rules) with a legal adviser.</p>
        </Section>

        <Section section="checkout" title="Checkout">
          <div className="grid gap-4 sm:grid-cols-2">
            <T name="default_country" label="Pre-selected delivery country" v={s.checkout?.default_country ?? "DE"} hint="2-letter code" />
          </div>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="guest_checkout" defaultChecked={s.checkout?.guest_checkout ?? true} className={ui.checkbox} /> Allow checkout without an account</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="terms_required" defaultChecked={s.checkout?.terms_required ?? true} className={ui.checkbox} /> Customer must accept terms before paying</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="collect_abandoned_carts" defaultChecked={s.checkout?.collect_abandoned_carts ?? true} className={ui.checkbox} /> Remember unfinished checkouts and send one reminder e-mail</label>
          </div>
        </Section>

        <Section section="analytics" title="Analytics & verification" description="Tracking only starts after the visitor accepts analytics cookies. Leave empty to disable.">
          <div className="grid gap-4 sm:grid-cols-2">
            <T name="ga4_measurement_id" label="Google Analytics 4 ID" v={s.analytics?.ga4_measurement_id} placeholder="G-XXXXXXXXXX" />
            <T name="meta_pixel_id" label="Meta (Facebook/Instagram) Pixel ID" v={s.analytics?.meta_pixel_id} />
          </div>
          <T name="search_console_verification" label="Google Search Console verification" v={s.analytics?.search_console_verification} hint="Paste the code or the whole <meta> tag" />
        </Section>
      </div>
    </div>
  );
}
