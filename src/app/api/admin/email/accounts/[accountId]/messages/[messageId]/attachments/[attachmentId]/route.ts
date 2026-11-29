import { createProviderForAccount } from "@/lib/email/provider-factory";
import { noStoreHeaders, requireEmailAdmin, jsonError } from "@/lib/email/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ accountId: string; messageId: string; attachmentId: string }> }) {
  try {
    await requireEmailAdmin(request, "contacts:read");
    const { accountId, messageId, attachmentId } = await context.params;
    const url = new URL(request.url);
    const provider = await createProviderForAccount(accountId);
    try {
      const attachment = await provider.getAttachment({ folder: url.searchParams.get("folder") ?? "INBOX", messageId: decodeURIComponent(messageId), attachmentId: decodeURIComponent(attachmentId) });
      return new Response(new Uint8Array(attachment.content), {
        headers: {
          ...noStoreHeaders(),
          "content-type": attachment.contentType,
          "content-length": String(attachment.size),
          "content-disposition": `attachment; filename="${sanitizeDisposition(attachment.filename)}"`,
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
        },
      });
    } finally {
      await provider.close();
    }
  } catch (error) {
    return jsonError(error);
  }
}

function sanitizeDisposition(filename: string) {
  return filename.replace(/["\r\n]/g, "").slice(0, 180);
}
