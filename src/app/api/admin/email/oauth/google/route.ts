import { requireEmailAdmin, jsonError } from "@/lib/email/auth";
import { startGoogleOAuth } from "@/lib/email/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const admin = await requireEmailAdmin(request, "contacts:update");
    const url = await startGoogleOAuth(admin);
    return Response.redirect(url, 302);
  } catch (error) {
    return jsonError(error);
  }
}
