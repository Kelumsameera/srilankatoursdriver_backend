import { createTitanAccount, listAccounts } from "@/lib/email/accounts";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import { recordEmailAudit } from "@/lib/email/audit";
import { syncAccount } from "@/lib/email/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return emailRoute(request, "contacts:read", async () => listAccounts(), { mutate: false });
}

export async function POST(request: Request) {
  return emailRoute(
    request,
    "contacts:update",
    async (admin) => {
      const body = (await readJson(request)) as { provider?: string; emailAddress?: string; displayName?: string; password?: string; appendSent?: boolean };
      if (body.provider !== "titan") throw new Error("Gmail accounts are connected through Google OAuth");
      const account = await createTitanAccount({ emailAddress: body.emailAddress ?? "", displayName: body.displayName, password: body.password ?? "", appendSent: body.appendSent === true });
      await recordEmailAudit({ accountId: account.id, action: "account.create", summary: "Titan email account created" }, admin);
      const sync = await syncAccount(account.id);
      const accounts = await listAccounts();
      return { account: accounts.find((item) => item.id === account.id) ?? account, sync };
    },
    { rateLimit: { key: "email-account-create", limit: 5, windowMs: 60_000 } },
  );
}
