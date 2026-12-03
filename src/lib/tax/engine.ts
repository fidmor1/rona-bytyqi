import type { I18nText } from "@/lib/i18n/config";
import type { Incoterm, TaxRule } from "@/lib/types";

/**
 * Configurable, auditable tax & customs engine (pure).
 *
 * Nothing is hardcoded: rates, thresholds, incoterms and IOSS settings come
 * from tax_rules / tax_country_rates, which must be reviewed with a tax
 * professional before activation. The result is stored on every order as an
 * audit snapshot (orders.tax_breakdown).
 *
 * Supported treatments
 *  - Domestic (Kosovo): VAT at the rule's rate, prices incl. or excl. VAT.
 *  - Export DAP: nothing collected; the customer pays import charges on arrival.
 *  - Export DDP: import VAT (+ duty above de minimis) collected at checkout.
 *  - EU IOSS: destination VAT collected when the consignment's intrinsic value
 *    is at or below the threshold (default EUR 150); above it, DAP/DDP applies.
 */

export class TaxConfigurationError extends Error {
  constructor(message: string, public readonly country: string) {
    super(message);
    this.name = "TaxConfigurationError";
  }
}

export interface TaxInput {
  country: string;
  /** Merchandise value after discounts, EUR cents (intrinsic consignment value). */
  goodsEurCents: number;
  shippingEurCents: number;
  /** Incoterm forced by the chosen shipping method (null = rule decides). */
  methodIncoterm?: Incoterm | null;
  rules: TaxRule[];
  countryRates: Record<string, number>;
}

export interface TaxResult {
  ruleCode: string | null;
  ruleId: string | null;
  scope: "domestic" | "export" | "none";
  treatment: "domestic_vat" | "dap" | "ddp" | "ioss" | "not_configured";
  incoterm: Incoterm;
  /** Amount ADDED to the order total. */
  taxEurCents: number;
  dutiesEurCents: number;
  /** VAT already contained in prices (domestic, prices incl. VAT) — for invoices only. */
  includedVatEurCents: number;
  vatRatePercent: number | null;
  dutyRatePercent: number | null;
  customerNotice: I18nText;
  breakdown: Record<string, unknown>;
}

const pct = (amount: number, rate: number) => Math.round((amount * rate) / 100);

export function selectRule(rules: TaxRule[], country: string): TaxRule | null {
  const active = rules.filter((r) => r.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const c = country.toUpperCase();
  return active.find((r) => r.countries.includes(c)) ?? active.find((r) => r.is_fallback) ?? null;
}

export function computeTax(input: TaxInput): TaxResult {
  const country = input.country.toUpperCase();
  const rule = selectRule(input.rules, country);
  const base = {
    includedVatEurCents: 0,
    dutyRatePercent: null as number | null,
  };

  if (!rule) {
    // No active rule: nothing is collected; the checkout shows a generic notice.
    return {
      ...base,
      ruleCode: null,
      ruleId: null,
      scope: "none",
      treatment: "not_configured",
      incoterm: input.methodIncoterm ?? "DAP",
      taxEurCents: 0,
      dutiesEurCents: 0,
      vatRatePercent: null,
      customerNotice: {},
      breakdown: { country, rule: null, note: "No active tax rule for destination" },
    };
  }

  const vatRateFor = (): number => {
    if (rule.use_country_vat_rates) {
      const r = input.countryRates[country];
      if (r == null) throw new TaxConfigurationError(`No VAT rate configured for ${country}`, country);
      return r;
    }
    if (rule.vat_rate_percent == null) throw new TaxConfigurationError(`Rule ${rule.code} has no VAT rate`, country);
    return Number(rule.vat_rate_percent);
  };

  const snapshot = {
    country,
    rule: { id: rule.id, code: rule.code, name: rule.name, reviewed_at: rule.reviewed_at },
    goods_eur_cents: input.goodsEurCents,
    shipping_eur_cents: input.shippingEurCents,
  };

  // ---- Domestic sale -------------------------------------------------------
  if (rule.scope === "domestic") {
    const rate = vatRateFor();
    const taxable = input.goodsEurCents + (rule.vat_applies_to_shipping ? input.shippingEurCents : 0);
    if (rule.prices_include_vat) {
      const included = Math.round((taxable * rate) / (100 + rate));
      return {
        ...base, ruleCode: rule.code, ruleId: rule.id, scope: "domestic", treatment: "domestic_vat",
        incoterm: "DAP", taxEurCents: 0, dutiesEurCents: 0, includedVatEurCents: included, vatRatePercent: rate,
        customerNotice: rule.customer_notice,
        breakdown: { ...snapshot, treatment: "domestic_vat", vat_rate: rate, prices_include_vat: true, included_vat_eur_cents: included },
      };
    }
    const vat = pct(taxable, rate);
    return {
      ...base, ruleCode: rule.code, ruleId: rule.id, scope: "domestic", treatment: "domestic_vat",
      incoterm: "DAP", taxEurCents: vat, dutiesEurCents: 0, vatRatePercent: rate, customerNotice: rule.customer_notice,
      breakdown: { ...snapshot, treatment: "domestic_vat", vat_rate: rate, taxable_eur_cents: taxable, vat_eur_cents: vat },
    };
  }

  // ---- Export --------------------------------------------------------------
  // EU IOSS: low-value consignments, VAT collected at checkout.
  if (rule.ioss_enabled && input.goodsEurCents <= rule.ioss_threshold_cents) {
    const rate = vatRateFor();
    const taxable = input.goodsEurCents + (rule.vat_applies_to_shipping ? input.shippingEurCents : 0);
    const vat = pct(taxable, rate);
    return {
      ...base, ruleCode: rule.code, ruleId: rule.id, scope: "export", treatment: "ioss", incoterm: "DDP",
      taxEurCents: vat, dutiesEurCents: 0, vatRatePercent: rate, customerNotice: rule.customer_notice,
      breakdown: { ...snapshot, treatment: "ioss", vat_rate: rate, taxable_eur_cents: taxable, vat_eur_cents: vat,
        ioss_threshold_cents: rule.ioss_threshold_cents, ioss_number_configured: Boolean(rule.ioss_number) },
    };
  }

  const incoterm: Incoterm = input.methodIncoterm ?? rule.incoterm;
  if (incoterm === "DAP") {
    return {
      ...base, ruleCode: rule.code, ruleId: rule.id, scope: "export", treatment: "dap", incoterm,
      taxEurCents: 0, dutiesEurCents: 0, vatRatePercent: null, customerNotice: rule.customer_notice,
      breakdown: { ...snapshot, treatment: "dap", note: "Import charges payable by the recipient on arrival" },
    };
  }

  // DDP: seller collects import duty and VAT in advance.
  const dutyBase = input.goodsEurCents + (rule.duty_applies_to_shipping ? input.shippingEurCents : 0);
  const dutyRate = rule.duty_rate_percent == null ? null : Number(rule.duty_rate_percent);
  if (dutyRate == null) throw new TaxConfigurationError(`Rule ${rule.code} (DDP) has no duty rate`, country);
  const dutyApplies = rule.duty_de_minimis_cents == null || input.goodsEurCents > rule.duty_de_minimis_cents;
  const duty = dutyApplies ? pct(dutyBase, dutyRate) : 0;
  const rate = vatRateFor();
  const vatBase = input.goodsEurCents + (rule.vat_applies_to_shipping ? input.shippingEurCents : 0) + duty;
  const vat = pct(vatBase, rate);
  return {
    ...base, ruleCode: rule.code, ruleId: rule.id, scope: "export", treatment: "ddp", incoterm: "DDP",
    taxEurCents: vat, dutiesEurCents: duty, vatRatePercent: rate, dutyRatePercent: dutyRate,
    customerNotice: rule.customer_notice,
    breakdown: { ...snapshot, treatment: "ddp", duty_rate: dutyRate, duty_base_eur_cents: dutyBase, duty_eur_cents: duty,
      duty_de_minimis_cents: rule.duty_de_minimis_cents, vat_rate: rate, vat_base_eur_cents: vatBase, vat_eur_cents: vat },
  };
}
