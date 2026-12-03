/**
 * Central access to environment variables. Server-only secrets must never be
 * imported into client components (they are not prefixed with NEXT_PUBLIC_).
 */
function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export function requireEnv(name: string): string {
  const v = read(name);
  if (!v) throw new Error(`Missing required environment variable ${name}. See docs/ENVIRONMENT.md.`);
  return v;
}

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
};

export const serverEnv = {
  get supabaseServiceRoleKey() {
    return requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  },
  get cronSecret() {
    return read("CRON_SECRET");
  },
  get emailProvider() {
    return (read("EMAIL_PROVIDER") ?? "none") as "resend" | "log" | "none";
  },
  get resendApiKey() {
    return read("RESEND_API_KEY");
  },
  get emailFrom() {
    return read("EMAIL_FROM");
  },
  get staffNotificationEmail() {
    return read("STAFF_NOTIFICATION_EMAIL");
  },
  get orderTokenSecret() {
    return requireEnv("ORDER_TOKEN_SECRET");
  },
  get allowTestPaymentProvider() {
    return process.env.NODE_ENV !== "production" && read("ALLOW_TEST_PAYMENT_PROVIDER") === "true";
  },
  read,
};

export const isSupabaseConfigured = () => Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);
