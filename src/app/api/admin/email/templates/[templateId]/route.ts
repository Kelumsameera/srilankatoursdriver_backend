import { deleteTemplate, updateTemplate } from "@/lib/email/templates";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import type { EmailTemplate } from "@/lib/email/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as Partial<Pick<EmailTemplate, "name" | "subject" | "html" | "text" | "shared" | "category" | "variables">> & { accountId?: string };
    return updateTemplate(templateId, body.accountId, body);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const url = new URL(request.url);
    return { deleted: await deleteTemplate(templateId, url.searchParams.get("accountId") ?? undefined) };
  });
}
