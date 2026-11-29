import { deleteDraft, getDraft, saveDraft, type DraftInput } from "@/lib/email/drafts";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ accountId: string; draftId: string }> }) {
  const { accountId, draftId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as Omit<DraftInput, "accountId">;
    return saveDraft({ ...body, accountId }, draftId);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ accountId: string; draftId: string }> }) {
  const { accountId, draftId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    return { deleted: await deleteDraft(accountId, draftId) };
  });
}

export async function GET(request: Request, context: { params: Promise<{ accountId: string; draftId: string }> }) {
  const { accountId, draftId } = await context.params;
  return emailRoute(request, "contacts:read", async () => {
    const draft = await getDraft(accountId, draftId);
    if (!draft) throw new Error("Draft not found");
    return draft;
  }, { mutate: false });
}
