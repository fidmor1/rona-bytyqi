import "server-only";
import { svc } from "@/lib/admin/a-db";
import { serverEnv } from "@/lib/env";
import { getAdapter } from "@/lib/payments/registry";

export interface CheckItem { key: string; label: string; ok: boolean; detail: string; href?: string }

/**
 * Launch checklist: verifies the real configuration (read with the service role
 * after the caller's admin guard). Nothing here is assumed or simulated.
 */
export async function launchChecklist(): Promise<CheckItem[]> {
  const db = svc();
  const [pm, ship, tax, pages, settings, rates] = await Promise.all([
    db.from("payment_methods").select("code, is_enabled, adapter, kind"),
    db.from("shipping_methods").select("id, price_cents, weight_tiers, is_active, shipping_zones!inner(is_active)").eq("is_active", true).eq("shipping_zones.is_active", true),
    db.from("tax_rules").select("code, is_active, requires_professional_review, reviewed_at"),
    db.from("pages").select("slug, is_published, needs_legal_review"),
    db.from("store_settings").select("key, value").in("key", ["store", "legal", "production"]),
    db.from("exchange_rates").select("currency, rate, is_manual, updated_at"),
  ]);
  const set = (k: string) => ((settings.data ?? []).find((s) => s.key === k)?.value ?? {}) as Record<string, unknown>;
  const store = set("store");
  const legal = set("legal");
  const prod = set("production");

  // Same rule as checkout: a method only counts if its adapter is really configured.
  const ready = (m: { adapter: string; kind: "card" | "manual_transfer" }) => { try { return getAdapter(m.adapter, m.kind).describe().configured; } catch { return false; } };
  const switchedOn = (pm.data ?? []).filter((m) => m.is_enabled);
  const enabledPm = switchedOn.filter(ready);
  const notReadyPm = switchedOn.filter((m) => !ready(m));
  const priced = (ship.data ?? []).filter((m) => m.price_cents != null || (Array.isArray(m.weight_tiers) && m.weight_tiers.length > 0));
  const activeTax = (tax.data ?? []).filter((t) => t.is_active);
  const unreviewedTax = activeTax.filter((t) => t.requires_professional_review && !t.reviewed_at);
  const legalSlugs = ["privacy-policy", "terms-and-conditions", "shipping-policy", "returns-and-refunds", "cookie-policy"];
  const allPages = pages.data ?? [];
  const missingPages = legalSlugs.filter((s) => !allPages.some((p) => p.slug === s));
  const notReady = allPages.filter((p) => legalSlugs.includes(p.slug) && (!p.is_published || p.needs_legal_review));
  const missingLegal = ["company_name", "registration_number", "fiscal_number", "address_line1", "city"].filter((k) => !String(legal[k] ?? "").trim());
  const missingContact = ["support_email", "phone"].filter((k) => !String(store[k] ?? "").trim());
  const ratesOk = ["USD", "GBP", "CHF"].filter((c) => !(rates.data ?? []).some((r) => r.currency === c && Number(r.rate) > 0));
  const staleRates = (rates.data ?? []).filter((r) => !r.is_manual && Date.now() - Date.parse(r.updated_at) > 7 * 86400000);
  const emailOk = serverEnv.emailProvider === "resend" && !!serverEnv.resendApiKey && !!serverEnv.emailFrom;

  return [
    { key: "payments", label: "A payment method is switched on", ok: enabledPm.length > 0,
      detail: [enabledPm.length ? `Working: ${enabledPm.map((m) => m.code).join(", ")}` : "No payment method is working — customers cannot pay.",
        notReadyPm.length ? `Switched on but not connected (hidden at checkout): ${notReadyPm.map((m) => m.code).join(", ")}` : ""].filter(Boolean).join(" · "), href: "/admin/payments/methods" },
    { key: "shipping", label: "Shipping methods with prices", ok: priced.length > 0,
      detail: priced.length ? `${priced.length} active method${priced.length === 1 ? "" : "s"} with a price` : "No active shipping method has a price yet.", href: "/admin/shipping" },
    { key: "tax", label: "Tax & customs rules reviewed and active", ok: activeTax.length > 0 && unreviewedTax.length === 0,
      detail: !activeTax.length ? "No tax rule is active." : unreviewedTax.length ? `Not yet professionally reviewed: ${unreviewedTax.map((t) => t.code).join(", ")}` : `${activeTax.length} active, reviewed`, href: "/admin/settings/tax" },
    { key: "pages", label: "Legal pages reviewed and published", ok: missingPages.length === 0 && notReady.length === 0,
      detail: [notReady.length ? `Not reviewed/published: ${notReady.map((p) => p.slug).join(", ")}` : "", missingPages.length ? `Missing: ${missingPages.join(", ")}` : ""].filter(Boolean).join(" · ") || "All legal pages published", href: "/admin/content/pages" },
    { key: "contact", label: "Store contact e-mail and phone", ok: missingContact.length === 0,
      detail: missingContact.length ? `Missing: ${missingContact.join(", ").replace(/_/g, " ")}` : String(store.support_email), href: "/admin/settings" },
    { key: "legal", label: "Company legal details", ok: missingLegal.length === 0,
      detail: missingLegal.length ? `Missing: ${missingLegal.join(", ").replace(/_/g, " ")}` : String(legal.company_name), href: "/admin/settings" },
    { key: "capacity", label: "Weekly production capacity", ok: Number(prod.weekly_capacity_units) > 0,
      detail: Number(prod.weekly_capacity_units) > 0 ? `${prod.weekly_capacity_units} pieces / week` : "Not set — made-to-order items cannot be booked.", href: "/admin/production/settings" },
    { key: "email", label: "E-mail sending configured", ok: emailOk,
      detail: emailOk ? `Sending from ${serverEnv.emailFrom}` : "Set EMAIL_PROVIDER=resend, RESEND_API_KEY and EMAIL_FROM on the server (see the deployment guide)." },
    { key: "rates", label: "Exchange rates (USD, GBP, CHF)", ok: ratesOk.length === 0 && staleRates.length === 0,
      detail: ratesOk.length ? `Missing: ${ratesOk.join(", ")}` : staleRates.length ? `Older than 7 days: ${staleRates.map((r) => r.currency).join(", ")}` : "Up to date", href: "/admin/settings/currencies" },
  ];
}
