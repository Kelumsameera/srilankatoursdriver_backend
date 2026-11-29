import { deleteAccount, requireAccount, updateTitanAccount } from "@/lib/email/accounts";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import { recordEmailAudit } from "@/lib/email/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(
    request,
    "contacts:update",
    async (admin) => {
      const body = (await readJson(request)) as { displayName?: string; password?: string; appendSent?: boolean };
      const account = await requireAccount(accountId);
      if (account.provider !== "titan") throw new Error("Gmail account settings are managed through OAuth");
      const updated = await updateTitanAccount(accountId, body);
      await recordEmailAudit({ accountId, action: "account.update", summary: "Email account updated" }, admin);
      return updated;
    },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(
    request,
    "contacts:update",
    async (admin) => {
      await deleteAccount(accountId);
      await recordEmailAudit({ accountId, action: "account.delete", summary: "Email account removed; provider mailbox untouched" }, admin);
      return { deleted: true };
    },
  );
}
