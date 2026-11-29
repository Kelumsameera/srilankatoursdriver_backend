import { setAccountStatus } from "@/lib/email/accounts";
import { createProviderForAccount } from "@/lib/email/provider-factory";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const provider = await createProviderForAccount(accountId);
    try {
      const result = await provider.testConnection();
      await setAccountStatus(accountId, result.ok ? "connected" : "error", result.ok ? undefined : result.message);
      return result;
    } finally {
      await provider.close();
    }
  });
}
