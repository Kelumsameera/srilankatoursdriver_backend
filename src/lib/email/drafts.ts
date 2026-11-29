import "server-only";
import { randomUUID } from "node:crypto";
import { emailCollection, ensureEmailIndexes } from "./mongo";
import { parseEmailAddresses, safeAttachmentFilename, safeContentType, safeHeaderValue, sanitizeOutgoingHtml } from "./sanitize";
import type { EmailAddress, EmailAttachmentMeta, EmailDraft } from "./types";

export interface DraftInput {
  accountId: string;
  from?: EmailAddress;
  to?: EmailAddress[] | string;
  cc?: EmailAddress[] | string;
  bcc?: EmailAddress[] | string;
  subject?: string;
  html?: string;
  text?: string;
  attachments?: Omit<EmailAttachmentMeta, "providerAttachmentId">[];
  inReplyTo?: string;
  references?: string[];
  threadId?: string;
}

export async function listDrafts(accountId: string): Promise<EmailDraft[]> {
  await ensureEmailIndexes();
  return (await emailCollection<EmailDraft>("email_drafts")).find({ accountId, status: "draft" }).sort({ updatedAt: -1 }).toArray();
}

export async function getDraft(accountId: string, draftId: string): Promise<EmailDraft | null> {
  await ensureEmailIndexes();
  return (await emailCollection<EmailDraft>("email_drafts")).findOne({ accountId, id: draftId });
}

export async function saveDraft(input: DraftInput, draftId?: string): Promise<EmailDraft> {
  await ensureEmailIndexes();
  const collection = await emailCollection<EmailDraft>("email_drafts");
  const existing = draftId ? await collection.findOne({ accountId: input.accountId, id: draftId }) : null;
  const now = new Date().toISOString();
  const draft: EmailDraft = {
    id: draftId ?? randomUUID(),
    accountId: input.accountId,
    ...(existing?.providerDraftId ? { providerDraftId: existing.providerDraftId } : {}),
    from: input.from ?? existing?.from ?? { address: "" },
    to: normalizeRecipients(input.to ?? existing?.to ?? []),
    cc: normalizeRecipients(input.cc ?? existing?.cc ?? []),
    bcc: normalizeRecipients(input.bcc ?? existing?.bcc ?? []),
    subject: safeHeaderValue(input.subject ?? existing?.subject ?? "", 998),
    html: sanitizeOutgoingHtml(input.html ?? existing?.html ?? ""),
    text: (input.text ?? existing?.text ?? "").slice(0, 1_000_000),
    attachments: (input.attachments ?? existing?.attachments ?? []).map((attachment) => ({ ...attachment, filename: safeAttachmentFilename(attachment.filename), contentType: safeContentType(attachment.contentType), inline: attachment.inline === true })).slice(0, 25),
    ...(input.inReplyTo ?? existing?.inReplyTo ? { inReplyTo: safeHeaderValue(input.inReplyTo ?? existing?.inReplyTo ?? "", 998) } : {}),
    references: (input.references ?? existing?.references ?? []).map((value) => safeHeaderValue(value, 998)).slice(0, 100),
    ...(input.threadId ?? existing?.threadId ? { threadId: safeHeaderValue(input.threadId ?? existing?.threadId ?? "", 998) } : {}),
    status: "draft",
    autoSavedAt: now,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await collection.updateOne({ accountId: input.accountId, id: draft.id }, { $set: draft }, { upsert: true });
  return draft;
}

export async function deleteDraft(accountId: string, draftId: string): Promise<boolean> {
  const result = await (await emailCollection<EmailDraft>("email_drafts")).deleteOne({ accountId, id: draftId });
  return result.deletedCount > 0;
}

export async function markDraftStatus(accountId: string, draftId: string, status: EmailDraft["status"]) {
  await (await emailCollection<EmailDraft>("email_drafts")).updateOne({ accountId, id: draftId }, { $set: { status, updatedAt: new Date().toISOString() } });
}

function normalizeRecipients(value: EmailAddress[] | string): EmailAddress[] {
  if (typeof value === "string") return parseEmailAddresses(value);
  return value.map((address) => ({ address: address.address.trim().toLowerCase(), ...(address.name ? { name: safeHeaderValue(address.name, 120) } : {}) }));
}
