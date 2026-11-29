import { createProviderForAccount } from "@/lib/email/provider-factory";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ accountId: string; folderId: string }> }) {
  const { accountId, folderId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as { name?: string };
    const provider = await createProviderForAccount(accountId);
    try {
      await provider.renameFolder({ id: decodeURIComponent(folderId), name: body.name ?? "" });
      return { renamed: true };
    } finally {
      await provider.close();
    }
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ accountId: string; folderId: string }> }) {
  const { accountId, folderId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const provider = await createProviderForAccount(accountId);
    try {
      await provider.deleteFolder(decodeURIComponent(folderId));
      return { deleted: true };
    } finally {
      await provider.close();
    }
  });
}
