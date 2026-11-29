import { getSignature, upsertSignature } from "@/lib/email/signatures";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import type { EmailSignature } from "@/lib/email/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:read", async () => getSignature(accountId), { mutate: false });
}

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as Omit<EmailSignature, "accountId">;
    return upsertSignature({ ...body, accountId });
  });
}
