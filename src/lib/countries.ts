/** ISO-3166 country list for address forms (Kosovo uses the user-assigned code XK). */
export const COUNTRY_CODES = [
  "XK","AL","MK","ME","RS","BA","HR","SI","AT","DE","CH","LI","IT","FR","BE","NL","LU","GB","IE","ES","PT","DK","SE","NO","FI","IS",
  "PL","CZ","SK","HU","RO","BG","GR","CY","MT","EE","LV","LT","TR","UA","MD","US","CA","MX","BR","AR","CL","CO","AU","NZ","JP","KR",
  "CN","HK","SG","AE","SA","QA","KW","BH","OM","IL","EG","MA","ZA","IN","TH","MY","ID","PH","VN",
] as const;

export function countryName(code: string, locale: string): string {
  if (code === "XK") return locale === "sq" ? "Kosova" : "Kosovo";
  try {
    return new Intl.DisplayNames([locale === "sq" ? "sq" : "en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function countryOptions(locale: string) {
  return COUNTRY_CODES.map((c) => ({ code: c, name: countryName(c, locale) })).sort((a, b) => a.name.localeCompare(b.name, locale));
}
