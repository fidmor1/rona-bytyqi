/** Formatting helpers for admin pages (safe in server and client components). */
const TZ = "Europe/Belgrade";

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(new Date(iso));
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));
}

/** Plain-date strings (YYYY-MM-DD) from the database, without TZ shifting. */
export function fmtDay(day: string | null | undefined): string {
  if (!day) return "—";
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function money2(cents: number | null | undefined, currency: string): string {
  if (cents == null) return "—";
  return `${(cents / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export const COUNTRY_NAMES: Record<string, string> = {
  XK: "Kosovo", AL: "Albania", MK: "North Macedonia", ME: "Montenegro", RS: "Serbia", BA: "Bosnia and Herzegovina",
  DE: "Germany", AT: "Austria", CH: "Switzerland", LI: "Liechtenstein", IT: "Italy", FR: "France", BE: "Belgium",
  NL: "Netherlands", LU: "Luxembourg", ES: "Spain", PT: "Portugal", GR: "Greece", SE: "Sweden", DK: "Denmark",
  FI: "Finland", NO: "Norway", IE: "Ireland", PL: "Poland", CZ: "Czechia", SK: "Slovakia", HU: "Hungary",
  RO: "Romania", BG: "Bulgaria", HR: "Croatia", SI: "Slovenia", EE: "Estonia", LV: "Latvia", LT: "Lithuania",
  CY: "Cyprus", MT: "Malta", GB: "United Kingdom", US: "United States", CA: "Canada", AU: "Australia",
  TR: "Turkey", AE: "United Arab Emirates", SA: "Saudi Arabia", QA: "Qatar",
};

export function countryName(code: string | null | undefined): string {
  if (!code) return "—";
  return COUNTRY_NAMES[code.toUpperCase()] ? `${COUNTRY_NAMES[code.toUpperCase()]} (${code.toUpperCase()})` : code.toUpperCase();
}

function tzOffsetMs(date: Date, tz: string = TZ): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return asUtc - date.getTime();
}

/** "YYYY-MM-DDTHH:mm" typed in the shop's time zone (Kosovo) → ISO timestamp. Returns null if empty, "invalid" if malformed. */
export function localInputToIso(value: string | null | undefined): string | null | "invalid" {
  const v = (value ?? "").trim();
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v);
  if (!m) return "invalid";
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  let t = guess - tzOffsetMs(new Date(guess));
  t = guess - tzOffsetMs(new Date(t));
  return Number.isFinite(t) ? new Date(t).toISOString() : "invalid";
}

/** ISO timestamp → "YYYY-MM-DDTHH:mm" in the shop's time zone, for datetime-local inputs. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const local = new Date(d.getTime() + tzOffsetMs(d));
  return local.toISOString().slice(0, 16);
}
