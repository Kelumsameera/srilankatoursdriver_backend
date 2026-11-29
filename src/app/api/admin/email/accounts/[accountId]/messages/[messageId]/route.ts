import { createProviderForAccount } from "@/lib/email/provider-factory";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import { classifyEmail } from "@/lib/email/classify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ accountId: string; messageId: string }> }) {
  const { accountId, messageId } = await context.params;
  return emailRoute(request, "contacts:read", async () => {
    const url = new URL(request.url);
    const provider = await createProviderForAccount(accountId);
    try {
      const message = await provider.getMessage({ folder: url.searchParams.get("folder") ?? "INBOX", id: decodeURIComponent(messageId) });
      return { ...message, classification: classifyEmail(message) };
    } finally {
      await provider.close();
    }
  }, { mutate: false });
}

export async function PATCH(request: Request, context: { params: Promise<{ accountId: string; messageId: string }> }) {
  const { accountId, messageId } = await context.params;
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as { action?: string; folder?: string; destination?: string; read?: boolean; starred?: boolean; spam?: boolean; confirmed?: boolean };
    const folder = body.folder ?? "INBOX";
    const id = decodeURIComponent(messageId);
    const provider = await createProviderForAccount(accountId);
    try {
      switch (body.action ?? "read") {
        case "read":
          await provider.setRead({ folder, id, read: body.read !== false });
          break;
        case "unread":
          await provider.setRead({ folder, id, read: false });
          break;
        case "starred":
          await provider.setStarred({ folder, id, starred: body.starred !== false });
          break;
        case "unstarred":
          await provider.setStarred({ folder, id, starred: false });
          break;
        case "archive":
          await provider.archiveMessage({ folder, id });
          break;
        case "trash":
          await provider.trashMessage({ folder, id });
          break;
        case "restore":
          await provider.restoreMessage({ folder, id });
          break;
        case "delete":
          if (body.confirmed !== true) throw new Error("Permanent deletion requires explicit confirmation");
          await provider.deleteMessage({ folder, id });
          break;
        case "spam":
          await provider.markSpam({ folder, id, spam: body.spam !== false });
          break;
        case "move":
          if (!body.destination) throw new Error("Destination folder is required");
          await provider.moveMessage({ folder, id, destination: body.destination });
          break;
        default:
          throw new Error("Unknown message action");
      }
      return { updated: true };
    } finally {
      await provider.close();
    }
  });
}
