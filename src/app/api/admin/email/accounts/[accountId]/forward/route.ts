import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import { forwardMessage, type ForwardCommand } from "@/lib/email/reply";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await context.params;
  return emailRoute(request, "contacts:update", async (admin) => {
    const body = (await readJson(request)) as Omit<ForwardCommand, "accountId" | "confirmed" | "idempotencyKey"> & { confirmed?: boolean; idempotencyKey?: string };
    return forwardMessage(admin, {
      ...body,
      accountId,
      confirmed: body.confirmed === true,
      idempotencyKey: request.headers.get("idempotency-key") || body.idempotencyKey || "",
    });
  }, { rateLimit: { key: "email-send", limit: 30, windowMs: 60_000 } });
}
