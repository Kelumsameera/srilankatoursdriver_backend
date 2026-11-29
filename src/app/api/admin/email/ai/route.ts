import { generateEmailAssistance, type EmailAiInput } from "@/lib/email/ai";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return emailRoute(
    request,
    "contacts:update",
    async () => generateEmailAssistance((await readJson(request)) as EmailAiInput),
    { rateLimit: { key: "email-ai", limit: 20, windowMs: 60_000 } },
  );
}
