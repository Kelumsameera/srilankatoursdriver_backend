import "server-only";
import { requireAccount } from "./accounts";
import { beginSendIdempotency, completeSendIdempotency, failSendIdempotency } from "./idempotency";
import { createProviderForAccount } from "./provider-factory";
import { getSignature } from "./signatures";
import { sanitizeOutgoingHtml, sanitizeSignatureHtml, safeHeaderValue, parseEmailAddresses, safeAttachmentFilename, safeContentType, normalizeEmailAddress, htmlToText } from "./sanitize";
import { recordEmailAudit } from "./audit";
import type { EmailAdmin } from "./auth";
import type { EmailAddress, SendEmailAttachment, SendEmailInput, SendEmailResult } from "./types";

export const MAX_ATTACHMENT_FILES = 25;
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export interface SendEmailCommand {
  accountId: string;
  from?: EmailAddress | string;
  to: EmailAddress[] | string | string[];
  cc?: EmailAddress[] | string | string[];
  bcc?: EmailAddress[] | string | string[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: SendEmailAttachment[];
  inReplyTo?: string;
  references?: string[];
  threadId?: string;
  appendSignature?: boolean;
  confirmed: boolean;
  idempotencyKey: string;
}

export async function sendEmail(admin: EmailAdmin, command: SendEmailCommand): Promise<SendEmailResult & { duplicate?: boolean }> {
  if (command.confirmed !== true) throw new Error("Sending requires explicit confirmation");
  if (!command.idempotencyKey || command.idempotencyKey.length > 200) throw new Error("A stable Idempotency-Key is required");
  const account = await requireAccount(command.accountId);
  const from = normalizeFrom(command.from, account.emailAddress, account.displayName);
  if (from.address.toLowerCase() !== account.emailAddress.toLowerCase()) throw new Error("Sending identity does not match the selected account");
  const to = parseEmailAddresses(command.to);
  const cc = parseEmailAddresses(command.cc ?? []);
  const bcc = parseEmailAddresses(command.bcc ?? []);
  if (!to.length) throw new Error("At least one recipient is required");
  if (to.length + cc.length + bcc.length > 100) throw new Error("Too many recipients");
  const subject = safeHeaderValue(command.subject ?? "", 998);
  if (!subject) throw new Error("Subject is required");
  let html = command.html ? sanitizeOutgoingHtml(command.html) : "";
  let text = (command.text ?? htmlToText(html)).slice(0, 1_000_000);
  if (command.appendSignature !== false) {
    const signature = await getSignature(account._id);
    if (signature) {
      const appended = appendSignature(html, text, signature.html ?? "", signature.text ?? "");
      html = appended.html;
      text = appended.text;
    }
  }
  const attachments = sanitizeAttachments(command.attachments ?? []);
  const input: SendEmailInput = {
    from,
    to,
    cc,
    bcc,
    subject,
    ...(html ? { html } : {}),
    text,
    ...(attachments.length ? { attachments } : {}),
    ...(command.inReplyTo ? { inReplyTo: safeHeaderValue(command.inReplyTo, 998) } : {}),
    ...(command.references?.length ? { references: command.references.map((value) => safeHeaderValue(value, 998)).slice(0, 100) } : {}),
    ...(command.threadId ? { threadId: safeHeaderValue(command.threadId, 998) } : {}),
  };

  const idempotencyKey = `${account._id}:${command.idempotencyKey}`;
  const started = await beginSendIdempotency(idempotencyKey, account._id);
  if (started.state === "duplicate") return { ...(started.result ?? { providerAccepted: false, appendedToSent: false, sentSync: "none" as const }), duplicate: true };
  const provider = await createProviderForAccount(account._id);
  try {
    const result = await provider.sendMail(input);
    if (!result.providerAccepted) {
      await failSendIdempotency(idempotencyKey, account._id, "Provider did not accept all recipients", true);
      await recordEmailAudit({ accountId: account._id, action: "email.send", summary: "Email delivery not confirmed", metadata: { recipientCount: to.length + cc.length + bcc.length, providerAccepted: false } }, admin);
      throw new Error("Email acceptance was not confirmed; check provider delivery before trying again");
    }
    await completeSendIdempotency(idempotencyKey, account._id, result);
    await recordEmailAudit({ accountId: account._id, action: "email.send", summary: "Email accepted by provider", messageId: result.messageId, providerMessageId: result.providerMessageId, metadata: { recipientCount: to.length + cc.length + bcc.length, appendedToSent: result.appendedToSent, providerAccepted: true } }, admin);
    return result;
  } catch (error) {
    await failSendIdempotency(idempotencyKey, account._id, error instanceof Error ? error.message.slice(0, 240) : "Send failed", true);
    await recordEmailAudit({ accountId: account._id, action: "email.send", summary: "Email send failed or delivery is ambiguous", metadata: { providerAccepted: false } }, admin);
    throw error;
  } finally {
    await provider.close();
  }
}

function normalizeFrom(value: EmailAddress | string | undefined, address: string, name: string): EmailAddress {
  if (!value) return { address: normalizeEmailAddress(address), name: safeHeaderValue(name, 120) };
  const parsed = parseEmailAddresses(value)[0];
  if (!parsed) return { address: normalizeEmailAddress(address), name: safeHeaderValue(name, 120) };
  return { address: normalizeEmailAddress(parsed.address), ...(parsed.name ? { name: safeHeaderValue(parsed.name, 120) } : { name: safeHeaderValue(name, 120) }) };
}

function sanitizeAttachments(attachments: SendEmailAttachment[]): SendEmailAttachment[] {
  if (attachments.length > MAX_ATTACHMENT_FILES) throw new Error(`Too many attachments; maximum is ${MAX_ATTACHMENT_FILES}`);
  let total = 0;
  return attachments.map((attachment) => {
    const content = Buffer.isBuffer(attachment.content) ? attachment.content : Buffer.from(attachment.content);
    total += content.length;
    if (content.length === 0) throw new Error("Empty attachments are not allowed");
    if (total > MAX_ATTACHMENT_BYTES) throw new Error(`Attachments exceed ${MAX_ATTACHMENT_BYTES} bytes`);
    return { filename: safeAttachmentFilename(attachment.filename), contentType: safeContentType(attachment.contentType), content, ...(attachment.cid ? { cid: safeHeaderValue(attachment.cid, 998) } : {}), ...(attachment.inline ? { inline: true } : {}) };
  });
}

function appendSignature(html: string, text: string, signatureHtml: string, signatureText: string): { html: string; text: string } {
  const safeSignatureHtml = sanitizeSignatureHtml(signatureHtml);
  const safeSignatureText = signatureText.trim();
  return { html: `${html}${html ? "<br><br>" : ""}${safeSignatureHtml}`, text: `${text}${text ? "\n\n" : ""}${safeSignatureText}`.trim() };
}
