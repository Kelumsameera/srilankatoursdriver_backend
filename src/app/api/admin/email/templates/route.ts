import { createTemplate, listTemplates } from "@/lib/email/templates";
import { readJson } from "@/lib/email/auth";
import { emailRoute } from "@/lib/email/route-helpers";
import type { EmailTemplate } from "@/lib/email/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  return emailRoute(request, "contacts:read", async () => listTemplates(url.searchParams.get("accountId") ?? undefined), { mutate: false });
}

export async function POST(request: Request) {
  return emailRoute(request, "contacts:update", async () => {
    const body = (await readJson(request)) as Omit<EmailTemplate, "id" | "createdAt" | "updatedAt" | "variables"> & { variables?: string[] };
    return createTemplate(body);
  });
}
