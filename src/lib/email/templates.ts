import "server-only";
import { randomUUID } from "node:crypto";
import { emailCollection, ensureEmailIndexes } from "./mongo";
import { escapeHtml, safeHeaderValue, sanitizeOutgoingHtml } from "./sanitize";
import type { EmailTemplate } from "./types";

export const SAFE_TEMPLATE_VARIABLES = [
  "customerName",
  "customerEmail",
  "bookingReference",
  "tourTitle",
  "arrivalDate",
  "departureDate",
  "travelDate",
  "passengerCount",
  "adults",
  "children",
  "vehicleDetails",
  "price",
  "currency",
  "companyName",
  "senderName",
] as const;

export async function listTemplates(accountId?: string): Promise<EmailTemplate[]> {
  await ensureEmailIndexes();
  const collection = await emailCollection<EmailTemplate & { _id?: string }>("email_templates");
  const query = accountId ? { $or: [{ accountId }, { shared: true }] } : {};
  const docs = await collection.find(query).sort({ updatedAt: -1 }).toArray();
  return docs.map((doc) => ({ ...doc, id: doc.id ?? doc._id ?? randomUUID() }));
}

export async function createTemplate(input: Omit<EmailTemplate, "id" | "createdAt" | "updatedAt" | "variables"> & { variables?: string[] }): Promise<EmailTemplate> {
  await ensureEmailIndexes();
  const now = new Date().toISOString();
  const template: EmailTemplate = {
    id: randomUUID(),
    ...input,
    name: safeHeaderValue(input.name, 120),
    subject: safeHeaderValue(input.subject, 998),
    html: sanitizeOutgoingHtml(input.html),
    text: input.text.slice(0, 1_000_000),
    variables: (input.variables ?? []).filter((value): value is (typeof SAFE_TEMPLATE_VARIABLES)[number] => (SAFE_TEMPLATE_VARIABLES as readonly string[]).includes(value)),
    createdAt: now,
    updatedAt: now,
  };
  await (await emailCollection<EmailTemplate>("email_templates")).insertOne(template as never);
  return template;
}

export async function updateTemplate(templateId: string, accountId: string | undefined, patch: Partial<Pick<EmailTemplate, "name" | "subject" | "html" | "text" | "shared" | "category" | "variables">>): Promise<EmailTemplate | null> {
  const collection = await emailCollection<EmailTemplate>("email_templates");
  const current = await collection.findOne({ id: templateId, ...(accountId ? { $or: [{ accountId }, { shared: true }] } : {}) });
  if (!current) return null;
  const set: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (patch.name !== undefined) set.name = safeHeaderValue(patch.name, 120);
  if (patch.subject !== undefined) set.subject = safeHeaderValue(patch.subject, 998);
  if (patch.html !== undefined) set.html = sanitizeOutgoingHtml(patch.html);
  if (patch.text !== undefined) set.text = patch.text.slice(0, 1_000_000);
  if (patch.shared !== undefined) set.shared = patch.shared === true;
  if (patch.category !== undefined) set.category = patch.category;
  if (patch.variables !== undefined) set.variables = patch.variables.filter((value) => (SAFE_TEMPLATE_VARIABLES as readonly string[]).includes(value));
  await collection.updateOne({ id: templateId }, { $set: set });
  return collection.findOne({ id: templateId });
}

export async function deleteTemplate(templateId: string, accountId?: string): Promise<boolean> {
  const collection = await emailCollection<EmailTemplate>("email_templates");
  const result = await collection.deleteOne({ id: templateId, ...(accountId ? { $or: [{ accountId }, { shared: true }] } : {}) });
  return result.deletedCount > 0;
}

/** Apply only allow-listed variables; values are HTML-escaped in HTML and raw-safe in text. */
export function applyTemplateVariables(template: Pick<EmailTemplate, "subject" | "html" | "text">, values: Record<string, string | number>): { subject: string; html: string; text: string } {
  const safe = new Map<string, string>();
  for (const name of SAFE_TEMPLATE_VARIABLES) {
    const value = values[name];
    if (value === undefined || value === null) continue;
    safe.set(name, safeHeaderValue(String(value), 500));
  }
  const replace = (input: string, escape: boolean) => input.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (!(SAFE_TEMPLATE_VARIABLES as readonly string[]).includes(key)) return match;
    const value = safe.get(key) ?? "";
    return escape ? escapeHtml(value) : value;
  });
  return { subject: replace(template.subject, false), html: replace(template.html, true), text: replace(template.text, false) };
}
