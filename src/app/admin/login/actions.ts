"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/server/rate-limit";

export async function signInAdmin(_: { error: string | null }, form: FormData): Promise<{ error: string | null }> {
  let email = String(form.get("email") ?? "").trim().toLowerCase();
  // Test sites only: ADMIN_LOGIN_DOMAIN lets "admin" stand for admin@<domain>. Never set it on the live shop.
  const domain = process.env.ADMIN_LOGIN_DOMAIN;
  if (domain && email && !email.includes("@")) email = `${email}@${domain}`;
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/admin");
  if (!(await rateLimit("admin-login", 10, 900))) return { error: "Too many attempts. Please wait 15 minutes." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "E-mail or password is incorrect." };
  const { data: admin } = await supabase.from("admin_users").select("is_active").eq("user_id", data.user.id).maybeSingle();
  if (!admin?.is_active) {
    await supabase.auth.signOut();
    return { error: "This account does not have administrator access." };
  }
  redirect(next.startsWith("/admin") ? next : "/admin");
}
