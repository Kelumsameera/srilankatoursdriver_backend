import "server-only";
import { requireAccount } from "./accounts";
import { createProviderForAccount } from "./provider-factory";
import { sendEmail } from "./send";
import { safeHeaderValue } from "./sanitize";
import type { EmailAdmin } from "./auth";
import type { EmailAddress, EmailMessage, SendEmailAttachment } from "./types";

export interface ReplyCommand {
  accountId: string;
  messageId: string;
  folder?: string;
  body: string;
  html?: string;
  replyAll?: boolean;
  to?: EmailAddress[] | string | string[];
  cc?: EmailAddress[] | string | string[];
  bcc?: EmailAddress[] | string | string[];
  attachments?: SendEmailAttachment[];
  appendSignature?: boolean;
  confirmed: boolean;
  idempotencyKey: string;
}

export async function replyToMessage(admin: EmailAdmin, command: ReplyCommand) {
  const account = await requireAccount(command.accountId);
  const provider = await createProviderForAccount(command.accountId);
  let original: EmailMessage;
  try {
    original = await provider.getMessage({ folder: command.folder ?? "INBOX", id: command.messageId });
  } finally {
    await provider.close();
  }
  const self = account.emailAddress.toLowerCase();
  const originalTo = original.to.map((address) => address.address.toLowerCase());
  const replyTo = command.to ?? original.from.map((address) => address.address).filter((address) => address.toLowerCase() !== self);
  const cc = command.cc ?? (command.replyAll ? [...original.to, ...original.cc].map((address) => address.address).filter((address) => address.toLowerCase() !== self && !originalTo.includes(address.toLowerCase())) : []);
  const subject = original.subject.toLowerCase().startsWith("re:") ? original.subject : `Re: ${original.subject || "(no subject)"}`;
  const references = [...original.references, ...(original.messageId ? [original.messageId] : [])].filter(Boolean).slice(-100);
  const quote = `\n\nOn ${new Date(original.date).toUTCString()}, ${original.from.map((address) => address.name ?? address.address).join(", ")} wrote:\n> ${original.text.split("\n").join("\n> ")}`;
  const bodyText = `${command.body}${quote}`;
  const bodyHtml = `${command.html ?? `<div>${escapeHtml(command.body)}</div>`}<br><blockquote>${escapeHtml(original.text)}</blockquote>`;
  return sendEmail(admin, {
    accountId: command.accountId,
    from: { address: account.emailAddress, name: account.displayName },
    to: replyTo,
    cc,
    bcc: command.bcc ?? [],
    subject: safeHeaderValue(subject, 998),
    html: bodyHtml,
    text: bodyText,
    attachments: command.attachments ?? [],
    ...(original.messageId ? { inReplyTo: original.messageId } : {}),
    references,
    ...(original.threadId ? { threadId: original.threadId } : {}),
    appendSignature: command.appendSignature,
    confirmed: command.confirmed,
    idempotencyKey: command.idempotencyKey,
  });
}

export interface ForwardCommand {
  accountId: string;
  messageId: string;
  folder?: string;
  to: EmailAddress[] | string | string[];
  cc?: EmailAddress[] | string | string[];
  bcc?: EmailAddress[] | string | string[];
  note?: string;
  htmlNote?: string;
  attachments?: SendEmailAttachment[];
  appendSignature?: boolean;
  confirmed: boolean;
  idempotencyKey: string;
}

export async function forwardMessage(admin: EmailAdmin, command: ForwardCommand) {
  const account = await requireAccount(command.accountId);
  const provider = await createProviderForAccount(command.accountId);
  let original: EmailMessage;
  const originalAttachments: SendEmailAttachment[] = [];
  try {
    original = await provider.getMessage({ folder: command.folder ?? "INBOX", id: command.messageId });
    for (const meta of original.attachments) {
      try {
        const attachment = await provider.getAttachment({ folder: original.folder, messageId: original.id, attachmentId: meta.id ?? meta.providerAttachmentId ?? meta.filename });
        originalAttachments.push({ filename: attachment.filename, contentType: attachment.contentType, content: attachment.content, ...(attachment.contentId ? { cid: attachment.contentId } : {}), ...(attachment.inline ? { inline: true } : {}) });
      } catch {
        // Skip attachments that cannot be re-downloaded; never invent content.
      }
    }
  } finally {
    await provider.close();
  }
  const subject = original.subject.toLowerCase().startsWith("fwd:") ? original.subject : `Fwd: ${original.subject || "(no subject)"}`;
  const forwardedText = `\n\n---------- Forwarded message ----------\nFrom: ${original.from.map((address) => address.address).join(", ")}\nDate: ${original.date}\nSubject: ${original.subject}\nTo: ${original.to.map((address) => address.address).join(", ")}\n\n${original.text}`;
  return sendEmail(admin, {
    accountId: command.accountId,
    from: { address: account.emailAddress, name: account.displayName },
    to: command.to,
    cc: command.cc ?? [],
    bcc: command.bcc ?? [],
    subject,
    html: `${command.htmlNote ?? (command.note ? `<div>${escapeHtml(command.note)}</div>` : "")}<br><blockquote>${escapeHtml(forwardedText)}</blockquote>`,
    text: `${command.note ?? ""}${forwardedText}`,
    attachments: [...originalAttachments, ...(command.attachments ?? [])],
    appendSignature: command.appendSignature,
    confirmed: command.confirmed,
    idempotencyKey: command.idempotencyKey,
  });
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
