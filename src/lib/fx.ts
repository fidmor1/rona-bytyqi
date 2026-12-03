import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Exchange rates from the European Central Bank's official daily reference
 * rates (EUR base). Manual rates set in Admin (is_manual = true) are never
 * overwritten. Display prices only — the charged currency is shown at checkout.
 */
const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

export function parseEcbXml(xml: string): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]/g)) {
    const r = Number(m[2]);
    if (Number.isFinite(r) && r > 0) rates[m[1]] = r;
  }
  return rates;
}

export async function syncEcbRates(currencies: string[] = ["USD", "GBP", "CHF"]): Promise<{ updated: string[]; skipped: string[] }> {
  const res = await fetch(ECB_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`ECB request failed: ${res.status}`);
  const rates = parseEcbXml(await res.text());
  const db = createServiceClient();
  const { data: existing } = await db.from("exchange_rates").select("currency, is_manual");
  const manual = new Set((existing ?? []).filter((r) => r.is_manual).map((r) => r.currency));
  const updated: string[] = [];
  const skipped: string[] = [];
  for (const c of currencies) {
    if (manual.has(c) || !rates[c]) {
      skipped.push(c);
      continue;
    }
    const { error } = await db.from("exchange_rates").upsert({ currency: c, rate: rates[c], source: "ecb", is_manual: false, updated_at: new Date().toISOString() });
    if (error) throw error;
    updated.push(c);
  }
  return { updated, skipped };
}
