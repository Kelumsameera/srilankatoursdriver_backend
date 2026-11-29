import { createProviderForAccount } from "@/lib/email/provider-factory";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:read", async () => {
    const provider = await createProviderForAccount(accountId);
    try {
      return await provider.listFolders();
    } finally {
      await provider.close();
    }
  }, { mutate: false });
}

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as { name?: string };
    const provider = await createProviderForAccount(accountId);
    try {
      return await provider.createFolder(body.name ?? "");
    } finally {
      await provider.close();
    }
  });
}
