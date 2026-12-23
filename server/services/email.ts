import nodemailer from "nodemailer";
import { config } from "../config.js";
import { insert, one, parseJson, update } from "../db.js";
import { decrypt, id, now } from "../util.js";

interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

/** A workspace can bring its own SMTP (so client emails come from their domain); otherwise the platform SMTP is used. */
function smtpFor(workspaceId?: string): SmtpSettings | null {
  if (workspaceId) {
    const ws = one<{ settings: string }>("SELECT settings FROM workspaces WHERE id = ?", workspaceId);
    const s = parseJson<{ smtp?: Partial<SmtpSettings> & { pass_enc?: string } }>(ws?.settings, {}).smtp;
    if (s?.host && s.from) {
      return {
        host: s.host,
        port: Number(s.port || 587),
        secure: !!s.secure,
        user: s.user || "",
        pass: s.pass_enc ? decrypt(s.pass_enc) : "",
        from: s.from,
      };
    }
  }
  if (config.smtp.host && config.smtp.from) return { ...config.smtp };
  return null;
}

export function emailConfigured(workspaceId?: string) {
  return !!smtpFor(workspaceId);
}

export interface MailResult {
  id: string;
  status: "sent" | "not_sent" | "failed";
  error?: string;
}

export async function sendMail(
  workspaceId: string | null,
  msg: { to: string; subject: string; text: string; replyTo?: string },
  related?: { type: string; id: string },
): Promise<MailResult> {
  const outboxId = id("out");
  if (workspaceId) {
    insert("outbox", {
      id: outboxId,
      workspace_id: workspaceId,
      to_email: msg.to,
      subject: msg.subject,
      body: msg.text,
      status: "queued",
      related_type: related?.type ?? null,
      related_id: related?.id ?? null,
      created_at: now(),
    });
  }
  const smtp = smtpFor(workspaceId ?? undefined);
  if (!smtp) {
    if (!config.isTest) console.log(`[email not sent: SMTP not configured] to=${msg.to} subject=${msg.subject}\n${msg.text}`);
    if (workspaceId) update("outbox", outboxId, { status: "not_sent", error: "Email isn't set up yet (Settings → Email)." });
    return { id: outboxId, status: "not_sent", error: "Email isn't set up yet. Add SMTP details in Settings → Email." };
  }
  try {
    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    });
    await transport.sendMail({ from: smtp.from, to: msg.to, subject: msg.subject, text: msg.text, replyTo: msg.replyTo });
    if (workspaceId) update("outbox", outboxId, { status: "sent", sent_at: now() });
    return { id: outboxId, status: "sent" };
  } catch (e: any) {
    if (workspaceId) update("outbox", outboxId, { status: "failed", error: String(e?.message ?? e) });
    return { id: outboxId, status: "failed", error: String(e?.message ?? e) };
  }
}
