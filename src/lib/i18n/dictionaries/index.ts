import type { Locale } from "@/lib/i18n/config";
import en, { type Dictionary } from "./en";
import sq from "./sq";

const dictionaries: Record<Locale, Dictionary> = { en, sq };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? en;
}

/** Fill {placeholders}: fmt("Only {n} left", { n: 2 }). */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] != null ? String(vars[k]) : `{${k}}`));
}

export type { Dictionary };
