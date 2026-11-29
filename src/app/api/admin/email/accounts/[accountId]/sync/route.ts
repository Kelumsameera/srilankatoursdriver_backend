import { syncAccount } from "@/lib/email/sync";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async () => syncAccount(accountId), { rateLimit: { key: "email-sync", limit: 10, windowMs: 60_000 } });
}
