import "server-only";
import { serverEnv } from "@/lib/env";

/**
 * E-mail delivery provider. Default implementation: Resend (HTTPS API).
 * Swap by adding another implementation of EmailProvider and selecting it
 * with EMAIL_PROVIDER. "log" prints mails to the server log (development);
 * "none" leaves mails queued in the outbox.
 */
export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface EmailProvider {
  id: string;
  send(mail: OutgoingEmail): Promise<{ id: string }>;
}

const resend: EmailProvider = {
  id: "resend",
  async send(mail) {
    const key = serverEnv.resendApiKey;
    const from = serverEnv.emailFrom;
    if (!key || !from) throw new Error("RESEND_API_KEY and EMAIL_FROM must be set");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, reply_to: mail.replyTo }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { id: string };
    return { id: body.id };
  },
};

const log: EmailProvider = {
  id: "log",
  async send(mail) {
    console.info(`[email:log] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
    return { id: `log-${Date.now()}` };
  },
};

export function getEmailProvider(): EmailProvider | null {
  switch (serverEnv.emailProvider) {
    case "resend": return resend;
    case "log": return log;
    default: return null;
  }
}
