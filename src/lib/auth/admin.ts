import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AdminRole } from "@/lib/types";

export interface AdminSession {
  userId: string;
  email: string;
  fullName: string;
  role: AdminRole;
}

export { ROLE_ACCESS, canAccess } from "@/lib/auth/access";
import { canAccess } from "@/lib/auth/access";

export async function getAdminSession(): Promise<AdminSession | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("admin_users")
    .select("user_id, email, full_name, role, is_active")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data || !data.is_active) return null;
  return { userId: data.user_id, email: data.email, fullName: data.full_name, role: data.role as AdminRole };
}

/**
 * Guard for admin pages and server actions. Redirects to the admin login when
 * signed out and throws when the role is not allowed for the area.
 */
export async function requireAdmin(area?: string): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (area && !canAccess(session.role, area)) {
    throw new Error("You do not have permission to perform this action.");
  }
  return session;
}
