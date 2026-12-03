export const locales = ["en", "sq"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const localeNames: Record<Locale, string> = { en: "English", sq: "Shqip" };
export const LOCALE_COOKIE = "rb_locale";

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (locales as readonly string[]).includes(v);
}

/** Translatable database text: {"en": "...", "sq": "..."} with English fallback. */
export type I18nText = Partial<Record<Locale, string>> & Record<string, string | undefined>;

export function tr(text: I18nText | null | undefined, locale: Locale): string {
  if (!text) return "";
  return (text[locale] && text[locale]!.trim()) || text.en || Object.values(text).find(Boolean) || "";
}

/** Prefix an internal path with the locale: href("/shop", "sq") -> "/sq/shop". */
export function href(path: string, locale: Locale): string {
  if (/^https?:\/\//.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return clean === "/" ? `/${locale}` : `/${locale}${clean}`;
}
