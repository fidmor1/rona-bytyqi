import { escapeHtml } from "@/lib/email/markdown";

/** Branded HTML wrapper for transactional e-mails (inline styles for clients). */
export function emailLayout(bodyHtml: string, opts: { preheader?: string; siteUrl: string; footer?: string }) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RONA BYTYQI</title></head>
<body style="margin:0;background:#f7f3ec;font-family:Helvetica,Arial,sans-serif;color:#1c1a17;">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(opts.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f3ec;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fffdf9;border:1px solid #e8dfd0;">
<tr><td style="padding:36px 40px 12px;text-align:center;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:6px;">RONA BYTYQI</td></tr>
<tr><td style="padding:0 40px;"><div style="height:1px;background:#d9c7a3;"></div></td></tr>
<tr><td style="padding:28px 40px 36px;font-size:15px;line-height:1.65;">${bodyHtml}</td></tr>
<tr><td style="padding:20px 40px 32px;font-size:12px;color:#7d7466;text-align:center;border-top:1px solid #efe7da;">
${opts.footer ?? ""}<br><a href="${opts.siteUrl}" style="color:#9a7b4f;">${opts.siteUrl.replace(/^https?:\/\//, "")}</a>
</td></tr>
</table></td></tr></table></body></html>`;
}
