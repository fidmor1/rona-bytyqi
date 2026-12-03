"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError, str, type ActionState } from "@/lib/admin/b-common";

const uuid = z.string().uuid();

export async function saveCustomerNotes(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin("customers");
  const id = str(form, "customerId");
  const notes = str(form, "notes");
  if (!uuid.safeParse(id).success || notes.length > 5000) return { ok: false, error: "Notes are too long (max 5000 characters)." };
  const db = await createClient();
  const { error } = await db.from("customers").update({ notes: notes || null }).eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/admin/customers/${id}`);
  return { ok: true, message: "Notes saved." };
}

export async function setMessageStatus(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin("customers");
  const id = str(form, "messageId");
  const status = str(form, "status");
  if (!uuid.safeParse(id).success || !["new", "answered", "archived"].includes(status)) return { ok: false, error: "Invalid request." };
  const db = await createClient();
  const { error } = await db.from("contact_messages").update({ status }).eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath("/admin/customers/messages");
  return { ok: true };
}
