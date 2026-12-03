import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Notice, PageHeader, StatusBadge, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { getAdapter } from "@/lib/payments/registry";
import type { I18nText } from "@/lib/i18n/config";
import { savePaymentMethod } from "./actions";

export const metadata = { title: "Payment methods" };

function describe(adapter: string) {
  try {
    return getAdapter(adapter).describe();
  } catch (e) {
    return { configured: false, missing: [e instanceof Error ? e.message : "unavailable"], notes: [] as string[] };
  }
}

export default async function PaymentMethodsPage() {
  const session = await requireAdmin("payments");
  const isSuper = session.role === "super_admin";
  const db = await createClient();
  const { data: methods } = await db.from("payment_methods").select("*").order("sort_order");

  return (
    <div className="max-w-4xl">
      <PageHeader back={{ href: "/admin/payments", label: "Payments" }} title="Payment methods"
        description="Turn each payment method on or off independently. A method is only offered at checkout when it is enabled and fully set up." />
      <div className="mb-6 space-y-3">
        <Notice tone="warn">
          <strong>Before enabling a money-transfer method:</strong> confirm with Western Union / MoneyGram / Ria that your account may be used to collect payments for a business,
          and only enter receiving details approved for that purpose. Do not use a personal account unless the provider has confirmed it is permitted.
        </Notice>
        <Notice>
          <strong>Visa / Mastercard</strong> requires a merchant agreement with a Kosovo acquiring bank (e.g. ProCredit or Raiffeisen), its official integration documentation and test credentials.
          The card option stays unavailable until the bank integration is implemented and tested.
        </Notice>
        {!isSuper && <Notice>Only a Super Admin can change payment methods.</Notice>}
      </div>
      <div className="space-y-6">
        {(methods ?? []).map((m) => {
          const d = describe(m.adapter);
          const dn = (m.display_name ?? {}) as I18nText;
          const desc = (m.description ?? {}) as I18nText;
          const ins = (m.instructions ?? {}) as I18nText;
          return (
            <Card key={m.code} title={<span className="flex items-center gap-3">{dn.en ?? m.code} <StatusBadge status={m.is_enabled ? "active" : "inactive"} label={m.is_enabled ? "Enabled" : "Disabled"} /></span>}>
              <div className="mb-4 rounded-sm bg-porcelain p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  Integration <code className="text-xs">{m.adapter}</code>:
                  <StatusBadge status={d.configured ? "ok" : "warn"} tone={d.configured ? "ok" : "warn"} label={d.configured ? "Ready" : "Not ready"} />
                </div>
                {d.missing.length > 0 && <p className="mt-1 text-xs text-stone">Missing: {d.missing.join(", ")}</p>}
                {d.notes.map((n) => <p key={n} className="mt-1 text-xs text-stone">{n}</p>)}
              </div>
              {isSuper ? (
                <ActionForm action={savePaymentMethod} submitLabel="Save">
                  <input type="hidden" name="code" value={m.code} />
                  <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="isEnabled" defaultChecked={m.is_enabled} className={ui.checkbox} /> Offer this method at checkout</label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name (English)"><input name="displayName_en" defaultValue={dn.en ?? ""} className={ui.input} /></Field>
                    <Field label="Name (Albanian)"><input name="displayName_sq" defaultValue={dn.sq ?? ""} className={ui.input} /></Field>
                    <Field label="Checkout description (English)"><textarea name="description_en" defaultValue={desc.en ?? ""} className={ui.textarea} /></Field>
                    <Field label="Checkout description (Albanian)"><textarea name="description_sq" defaultValue={desc.sq ?? ""} className={ui.textarea} /></Field>
                    {m.kind === "manual_transfer" ? (
                      <>
                        <Field label="Payment instructions (English)" hint="Receiver name, city/country, any business ID the customer needs. Shown after the order is placed.">
                          <textarea name="instructions_en" defaultValue={ins.en ?? ""} className={`${ui.textarea} min-h-32`} />
                        </Field>
                        <Field label="Payment instructions (Albanian)"><textarea name="instructions_sq" defaultValue={ins.sq ?? ""} className={`${ui.textarea} min-h-32`} /></Field>
                      </>
                    ) : (
                      <>
                        <input type="hidden" name="instructions_en" value={ins.en ?? ""} />
                        <input type="hidden" name="instructions_sq" value={ins.sq ?? ""} />
                      </>
                    )}
                    <Field label="Hold items for (minutes)" hint={m.kind === "manual_transfer" ? "Time the customer has to send the transfer. 4320 = 3 days." : "Time to complete card payment. 30 is typical."}>
                      <input name="reservationMinutes" inputMode="numeric" defaultValue={m.reservation_minutes} className={ui.input} />
                    </Field>
                    <Field label="Currency charged" hint="The currency the customer actually pays. Usually EUR.">
                      <input name="chargeCurrency" defaultValue={m.charge_currency} maxLength={3} className={ui.input} />
                    </Field>
                  </div>
                </ActionForm>
              ) : (
                <p className="text-sm text-stone">Holds items for {m.reservation_minutes} minutes · charges in {m.charge_currency}.</p>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
