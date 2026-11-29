import "server-only";
import { assertEmailCsrf, jsonError, noStoreHeaders, requireEmailAdmin, type EmailAdmin, type EmailPermission } from "./auth";
import { checkEmailRateLimit } from "./rate-limit";

export async function emailRoute<T>(
  request: Request,
  permission: EmailPermission,
  handler: (admin: EmailAdmin) => Promise<T>,
  options: { mutate?: boolean; rateLimit?: { key: string; limit: number; windowMs: number } } = {},
): Promise<Response> {
  try {
    if (options.mutate !== false) assertEmailCsrf(request);
    const admin = await requireEmailAdmin(request, permission);
    if (options.rateLimit) {
      const limit = await checkEmailRateLimit(`${options.rateLimit.key}:${admin.id}`, options.rateLimit.limit, options.rateLimit.windowMs);
      if (!limit.allowed) return Response.json({ success: false, message: "Rate limit exceeded", code: "RATE_LIMITED" }, { status: 429, headers: { ...noStoreHeaders(), "retry-after": String(Math.ceil(limit.retryAfterMs / 1000)) } });
    }
    const data = await handler(admin);
    return Response.json({ success: true, data }, { headers: noStoreHeaders() });
  } catch (error) {
    return jsonError(error);
  }
}

export function ok(data: unknown, status = 200) {
  return Response.json({ success: true, data }, { status, headers: noStoreHeaders() });
}
