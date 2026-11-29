import { requireEmailAdmin } from "@/lib/email/auth";
import { completeGoogleOAuth } from "@/lib/email/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const admin = await requireEmailAdmin(request, "contacts:update");
    const url = new URL(request.url);
    const state = url.searchParams.get("state") ?? "";
    const code = url.searchParams.get("code") ?? "";
    if (url.searchParams.get("error")) throw new Error("Google OAuth was denied");
    if (!state || !code) throw new Error("Missing OAuth state or code");
    await completeGoogleOAuth(admin, { state, code });
    return Response.redirect(new URL("/admin/email/settings?connected=gmail", request.url).toString(), 302);
  } catch {
    return Response.redirect(new URL("/admin/email/settings?oauth_error=gmail", request.url).toString(), 302);
  }
}
