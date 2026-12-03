"use server";
import { cookies } from "next/headers";
import { COUNTRY_COOKIE, CURRENCY_COOKIE, isCurrency } from "@/lib/money";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";

const YEAR = 60 * 60 * 24 * 365;

/** Saves language / currency / destination preferences (strictly necessary cookies). */
export async function savePreferences(input: { currency?: string; country?: string; locale?: string }) {
  const c = await cookies();
  const opts = { path: "/", maxAge: YEAR, sameSite: "lax" as const, httpOnly: false };
  if (input.currency && isCurrency(input.currency)) c.set(CURRENCY_COOKIE, input.currency, opts);
  if (input.country && /^[A-Z]{2}$/.test(input.country)) c.set(COUNTRY_COOKIE, input.country, opts);
  if (input.locale && isLocale(input.locale)) c.set(LOCALE_COOKIE, input.locale, opts);
}
