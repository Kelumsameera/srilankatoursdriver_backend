import "server-only";
import nodemailer from "nodemailer";
import { randomUUID } from "node:crypto";
import { safeAttachmentFilename, safeContentType, safeHeaderValue, sanitizeOutgoingHtml } from "./sanitize";
import type { EmailAddress, SendEmailInput } from "./types";

export function formatAddress(address: EmailAddress): string {
  const email = safeHeaderValue(address.address, 254);
  const name = address.name ? safeHeaderValue(address.name, 120).replace(/["<>]/g, "") : "";
  return name ? `${name} <${email}>` : email;
}

export function makeMessageId(domain = "srilankatoursdriver.com"): string {
  return `<${randomUUID()}@${domain}>`;
}

export function safeReference(value: string): string {
  return safeHeaderValue(value, 998);
}

/** Build a raw RFC 5322 MIME message without connecting to SMTP. */
export async function buildRawMime(input: SendEmailInput): Promise<Buffer> {
  const subject = safeHeaderValue(input.subject, 998);
  const messageId = input.messageId ? safeReference(input.messageId) : makeMessageId();
  const html = input.html ? sanitizeOutgoingHtml(input.html) : undefined;
  const text = input.text ?? (html ? stripTags(html) : "");
  const transport = nodemailer.createTransport({ streamTransport: true, newline: "unix", buffer: true });
  const info = await transport.sendMail({
    from: formatAddress(input.from),
    to: input.to.map(formatAddress).join(", "),
    ...(input.cc?.length ? { cc: input.cc.map(formatAddress).join(", ") } : {}),
    ...(input.bcc?.length ? { bcc: input.bcc.map(formatAddress).join(", ") } : {}),
    subject,
    text,
    ...(html ? { html } : {}),
    messageId,
    ...(input.inReplyTo ? { inReplyTo: safeReference(input.inReplyTo) } : {}),
    ...(input.references?.length ? { references: input.references.map(safeReference) } : {}),
    ...(input.headers ? { headers: sanitizeHeaders(input.headers) } : {}),
    attachments: (input.attachments ?? []).map((attachment) => ({
      filename: safeAttachmentFilename(attachment.filename),
      contentType: safeContentType(attachment.contentType),
      content: attachment.content,
      ...(attachment.cid ? { cid: safeHeaderValue(attachment.cid, 998) } : {}),
      ...(attachment.inline ? { contentDisposition: "inline" as const } : {}),
    })),
  });
  const message = (info as { message?: Buffer | string }).message;
  if (Buffer.isBuffer(message)) return message;
  return Buffer.from(message ?? "", "utf8");
}

export function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!/^[A-Za-z0-9-]+$/.test(key)) continue;
    // Prevent overriding structural headers or injecting CRLF.
    if (/^(from|to|cc|bcc|subject|content-type|content-transfer-encoding|mime-version|date|message-id)$/i.test(key)) continue;
    out[key] = safeHeaderValue(value, 998);
  }
  return out;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function base64UrlEncode(buffer: Buffer): string {
  return buffer.toString("base64url");
}
