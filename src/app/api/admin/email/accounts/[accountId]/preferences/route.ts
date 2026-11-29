import { updateAccountPreferences } from "@/lib/email/accounts";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import type { EmailNotificationPreferences } from "@/lib/email/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as Partial<EmailNotificationPreferences>;
    await updateAccountPreferences(accountId, body);
    return { updated: true };
  });
}
