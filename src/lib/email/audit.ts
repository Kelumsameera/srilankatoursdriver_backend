import "server-only";
import { randomUUID } from "node:crypto";
import type { EmailAdmin } from "./auth";
import { emailCollection, ensureEmailIndexes } from "./mongo";

export interface EmailAuditRecord {
  _id?: string;
  id: string;
  accountId?: string;
  adminUserId?: string;
  adminEmail?: string;
  action: string;
  summary: string;
  messageId?: string;
  providerMessageId?: string;
  metadata?: Record<string, string | number | boolean>;
  createdAt: Date;
}

const SENSITIVE_KEYS = /(password|secret|token|refresh|access|credential|private|body|html|text|attachment)/i;

export async function recordEmailAudit(input: Omit<EmailAuditRecord, "id" | "createdAt" | "_id">, admin?: EmailAdmin) {
  await ensureEmailIndexes();
  const metadata: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input.metadata ?? {})) {
    if (SENSITIVE_KEYS.test(key)) continue;
    metadata[key] = value;
  }
  const record: EmailAuditRecord = {
    id: randomUUID(),
    ...input,
    ...(admin ? { adminUserId: admin.id, adminEmail: admin.email } : {}),
    metadata,
    createdAt: new Date(),
  };
  await (await emailCollection<EmailAuditRecord>("email_audit_logs")).insertOne(record as never);
}
