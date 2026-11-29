import { sendEmail, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_FILES, type SendEmailCommand } from "@/lib/email/send";
import { safeContentType, safeAttachmentFilename } from "@/lib/email/sanitize";
import { emailRoute } from "@/lib/email/route-helpers";
import type { SendEmailAttachment } from "@/lib/email/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(
    request,
    "contacts:update",
    async (admin) => {
      const command = await parseSendRequest(request, accountId);
      return sendEmail(admin, command);
    },
    { rateLimit: { key: "email-send", limit: 30, windowMs: 60_000 } },
  );
}

async function parseSendRequest(request: Request, accountId: string): Promise<SendEmailCommand> {
  const contentType = request.headers.get("content-type") ?? "";
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_ATTACHMENT_BYTES + 2_000_000) throw new Error("Request is too large");
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const attachments: SendEmailAttachment[] = [];
    const files = [...form.getAll("attachments"), ...form.getAll("attachment")].filter((value): value is File => value instanceof File);
    if (files.length > MAX_ATTACHMENT_FILES) throw new Error(`Too many attachments; maximum is ${MAX_ATTACHMENT_FILES}`);
    let total = 0;
    for (const file of files) {
      total += file.size;
      if (total > MAX_ATTACHMENT_BYTES) throw new Error(`Attachments exceed ${MAX_ATTACHMENT_BYTES} bytes`);
      attachments.push({ filename: safeAttachmentFilename(file.name), contentType: safeContentType(file.type), content: Buffer.from(await file.arrayBuffer()) });
    }
    return {
      accountId,
      from: stringField(form, "from") || undefined,
      to: stringField(form, "to"),
      cc: stringField(form, "cc") || undefined,
      bcc: stringField(form, "bcc") || undefined,
      subject: stringField(form, "subject"),
      html: stringField(form, "html") || undefined,
      text: stringField(form, "text") || undefined,
      inReplyTo: stringField(form, "inReplyTo") || undefined,
      references: parseReferences(stringField(form, "references")),
      threadId: stringField(form, "threadId") || undefined,
      appendSignature: stringField(form, "appendSignature") !== "false",
      confirmed: stringField(form, "confirmed") === "true",
      idempotencyKey: request.headers.get("idempotency-key") || stringField(form, "idempotencyKey"),
      attachments,
    };
  }
  const body = (await request.json()) as Partial<SendEmailCommand>;
  return {
    ...body,
    accountId,
    to: body.to ?? "",
    subject: body.subject ?? "",
    confirmed: body.confirmed === true,
    idempotencyKey: request.headers.get("idempotency-key") || body.idempotencyKey || "",
    attachments: body.attachments ?? [],
  };
}

function stringField(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

function parseReferences(value: string): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    // comma/space separated fallback
  }
  return value.split(/[\s,]+/).filter(Boolean);
}
