"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { audit, logError } from "@/lib/server/log";
import { publicEnv } from "@/lib/env";
import { friendlyDbError, str, type ActionState } from "@/lib/admin/b-common";

const ROLES = ["super_admin", "product_manager", "order_manager", "production_manager"] as const;
const uuid = z.string().uuid();

function done(message: string): ActionState {
  revalidatePath("/admin/settings/users");
  return { ok: true, message };
}

function tempPassword(): string {
  // 18 characters from an unambiguous alphabet + a symbol and digit, so it passes typical password rules.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(16);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return `${out}-${(randomBytes(1)[0] % 90) + 10}`;
}

async function findAuthUserId(email: string): Promise<string | null> {
  const svc = createServiceClient();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) return null;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}

export async function addAdmin(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("Enter a valid e-mail address."),
      fullName: z.string().trim().min(2, "Enter the person's name.").max(120),
      role: z.enum(ROLES, { message: "Choose a role." }),
      mode: z.enum(["password", "invite"]),
    })
    .safeParse({ email: str(form, "email"), fullName: str(form, "fullName"), role: str(form, "role"), mode: str(form, "mode") || "password" });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const { email, fullName, role, mode } = parsed.data;

  const db = await createClient();
  const { data: existing } = await db.from("admin_users").select("user_id, is_active").eq("email", email).maybeSingle();
  if (existing) return { ok: false, error: existing.is_active ? "This person is already on your team." : "This person is on your team but deactivated — reactivate them in the list below." };

  const svc = createServiceClient();
  let userId: string | null = null;
  let password: string | null = null;
  let note = "";

  if (mode === "invite") {
    const { data, error } = await svc.auth.admin.inviteUserByEmail(email, { redirectTo: `${publicEnv.siteUrl}/admin/login`, data: { full_name: fullName } });
    if (error) {
      userId = await findAuthUserId(email);
      if (!userId) {
        await logError("admin.users.invite", error, { role });
        return { ok: false, error: "The invitation e-mail could not be sent (e-mail sending for sign-ins may not be set up yet). Use “Create with temporary password” instead." };
      }
      note = " They already had an account, so they can sign in with their existing password.";
    } else {
      userId = data.user?.id ?? null;
      note = " An invitation e-mail has been sent.";
    }
  } else {
    password = tempPassword();
    const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error) {
      userId = await findAuthUserId(email);
      if (!userId) {
        await logError("admin.users.create", error, { role });
        return { ok: false, error: "Could not create the account. Please try again." };
      }
      password = null;
      note = " They already had an account (for example as a customer), so they sign in with their existing password.";
    } else {
      userId = data.user?.id ?? null;
    }
  }
  if (!userId) return { ok: false, error: "Could not create the account. Please try again." };

  const { error } = await db.from("admin_users").insert({ user_id: userId, email, full_name: fullName, role, is_active: true });
  if (error) return { ok: false, error: error.code === "23505" ? "This person is already on your team." : friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "admin_user.add", entity: "admin_users", entityId: userId, after: { email, role, mode } });
  return done(
    password
      ? `${fullName} added. Temporary password (shown only now — copy it and send it privately): ${password}  — they sign in at /admin/login and should change it.`
      : `${fullName} added.${note}`,
  );
}

/** Never leave the store without an active owner account. */
async function wouldRemoveLastSuperAdmin(targetUserId: string): Promise<boolean> {
  const db = await createClient();
  const { data } = await db.from("admin_users").select("user_id").eq("role", "super_admin").eq("is_active", true);
  const supers = (data ?? []).map((r) => r.user_id as string);
  return supers.length <= 1 && supers.includes(targetUserId);
}

export async function changeRole(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const userId = str(form, "userId");
  const role = str(form, "role") as (typeof ROLES)[number];
  if (!uuid.safeParse(userId).success || !ROLES.includes(role)) return { ok: false, error: "Invalid request." };
  if (userId === session.userId) return { ok: false, error: "You cannot change your own role. Ask another owner account to do it." };
  if (role !== "super_admin" && (await wouldRemoveLastSuperAdmin(userId))) return { ok: false, error: "This is the only active owner (super admin). Make someone else an owner first." };
  const db = await createClient();
  const { data: before } = await db.from("admin_users").select("role").eq("user_id", userId).maybeSingle();
  if (!before) return { ok: false, error: "Team member not found." };
  const { error } = await db.from("admin_users").update({ role }).eq("user_id", userId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "admin_user.role", entity: "admin_users", entityId: userId, before, after: { role } });
  return done("Role updated.");
}

export async function setAdminActive(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const userId = str(form, "userId");
  const active = str(form, "active") === "true";
  if (!uuid.safeParse(userId).success) return { ok: false, error: "Invalid request." };
  if (!active && userId === session.userId) return { ok: false, error: "You cannot deactivate your own account." };
  if (!active && (await wouldRemoveLastSuperAdmin(userId))) return { ok: false, error: "This is the only active owner (super admin) and cannot be deactivated." };
  const db = await createClient();
  const { error } = await db.from("admin_users").update({ is_active: active }).eq("user_id", userId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: active ? "admin_user.activate" : "admin_user.deactivate", entity: "admin_users", entityId: userId });
  return done(active ? "Access restored." : "Access removed. They can no longer open the admin.");
}

export async function resetAdminPassword(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const userId = str(form, "userId");
  if (!uuid.safeParse(userId).success) return { ok: false, error: "Invalid request." };
  if (userId === session.userId) return { ok: false, error: "Change your own password from your account instead." };
  const db = await createClient();
  const { data: target } = await db.from("admin_users").select("email").eq("user_id", userId).maybeSingle();
  if (!target) return { ok: false, error: "Team member not found." };
  const password = tempPassword();
  const { error } = await createServiceClient().auth.admin.updateUserById(userId, { password });
  if (error) {
    await logError("admin.users.reset_password", error, {});
    return { ok: false, error: "Could not set a new password. Please try again." };
  }
  await audit({ actorId: session.userId, actorLabel: session.email, action: "admin_user.reset_password", entity: "admin_users", entityId: userId });
  return done(`New temporary password for ${target.email} (shown only now): ${password}`);
}
