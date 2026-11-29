import "server-only";
import { emailCollection, ensureEmailIndexes } from "./mongo";
import { safeHeaderValue, sanitizeSignatureHtml } from "./sanitize";
import type { EmailSignature } from "./types";

export async function getSignature(accountId: string): Promise<EmailSignature | null> {
  await ensureEmailIndexes();
  return (await emailCollection<EmailSignature & { _id?: string }>("email_signatures")).findOne({ accountId });
}

export async function upsertSignature(input: EmailSignature): Promise<EmailSignature> {
  await ensureEmailIndexes();
  const signature: EmailSignature = {
    ...input,
    accountId: input.accountId,
    name: safeHeaderValue(input.name || "Default", 120),
    ...(input.businessName ? { businessName: safeHeaderValue(input.businessName, 120) } : {}),
    ...(input.senderName ? { senderName: safeHeaderValue(input.senderName, 120) } : {}),
    ...(input.jobTitle ? { jobTitle: safeHeaderValue(input.jobTitle, 120) } : {}),
    ...(input.phone ? { phone: safeHeaderValue(input.phone, 60) } : {}),
    ...(input.whatsapp ? { whatsapp: safeHeaderValue(input.whatsapp, 60) } : {}),
    ...(input.email ? { email: safeHeaderValue(input.email, 254) } : {}),
    ...(input.website ? { website: safeUrl(input.website) } : {}),
    ...(input.logoUrl ? { logoUrl: safeUrl(input.logoUrl) } : {}),
    socialLinks: (input.socialLinks ?? []).map((link) => ({ label: safeHeaderValue(link.label, 60), url: safeUrl(link.url) })).filter((link) => link.url),
    ...(input.html !== undefined ? { html: sanitizeSignatureHtml(input.html) } : {}),
    ...(input.text !== undefined ? { text: input.text.slice(0, 20_000) } : {}),
    autoSelect: input.autoSelect !== false,
  };
  await (await emailCollection<EmailSignature>("email_signatures")).updateOne({ accountId: input.accountId }, { $set: signature }, { upsert: true });
  return signature;
}

function safeUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.toString();
  } catch {
    // invalid URLs are dropped
  }
  return "";
}
