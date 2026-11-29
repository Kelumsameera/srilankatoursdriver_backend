import { listDrafts, saveDraft, type DraftInput } from "@/lib/email/drafts";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:read", async () => listDrafts(accountId), { mutate: false });
}

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as Omit<DraftInput, "accountId">;
    return saveDraft({ ...body, accountId });
  });
}
