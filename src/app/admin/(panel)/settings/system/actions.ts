"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { serviceDb as createServiceClient } from "@/lib/admin/b-service";
import { audit, logError } from "@/lib/server/log";
import { processOutbox } from "@/lib/email/outbox";
import { serverEnv } from "@/lib/env";
import { friendlyDbError, str, type ActionState } from "@/lib/admin/b-common";

export async function retryEmail(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  const id = str(form, "emailId");
  const all = id === "all-failed";
  if (!all && !z.string().uuid().safeParse(id).success) return { ok: false, error: "Invalid e-mail." };
  const db = createServiceClient();
  let q = db.from("email_outbox").update({ status: "queued", attempts: 0, send_after: new Date().toISOString(), last_error: null });
  q = all ? q.eq("status", "failed") : q.eq("id", id).in("status", ["failed", "skipped"]);
  const { data, error } = await q.select("id");
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "email.retry", entity: "email_outbox", entityId: all ? "all-failed" : id, after: { count: data?.length ?? 0 } });
  revalidatePath("/admin/settings/system");
  return { ok: true, message: `${data?.length ?? 0} e-mail(s) queued again.` };
}

export async function sendQueuedNow(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("settings");
  void form;
  if (serverEnv.emailProvider === "none") return { ok: false, error: "E-mail sending is not configured (EMAIL_PROVIDER). E-mails stay queued until it is." };
  try {
    const r = await processOutbox(50);
    await audit({ actorId: session.userId, actorLabel: session.email, action: "email.process", entity: "email_outbox", after: r });
    revalidatePath("/admin/settings/system");
    return { ok: true, message: `Sent ${r.sent}, failed ${r.failed}, skipped ${r.skipped}.` };
  } catch (e) {
    await logError("admin.email.process", e, {});
    return { ok: false, error: "Sending failed. See the error log below." };
  }
}
