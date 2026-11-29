import "server-only";
import { SERVER_API_URL } from "@/lib/config";
import { emailModuleEnabled } from "./env";

export type EmailPermission = "contacts:read" | "contacts:update";

export interface EmailAdmin {
  id: string;
  name: string;
  email: string;
  roleName?: string;
  permissions: string[];
}

export class EmailModuleError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "EmailModuleError";
  }
}

export function hasPermission(granted: readonly string[], required: string): boolean {
  if (granted.includes("*")) return true;
  if (granted.includes(required)) return true;
  const [module] = required.split(":");
  return granted.includes(`${module}:*`);
}

/** Verify the existing admin session and role on the server; never trust client-side role checks. */
export async function requireEmailAdmin(request: Request, permission: EmailPermission): Promise<EmailAdmin> {
  if (!emailModuleEnabled()) throw new EmailModuleError(503, "Email Management is disabled", "EMAIL_MODULE_DISABLED");
  const cookie = request.headers.get("cookie") ?? "";
  if (!cookie) throw new EmailModuleError(401, "Admin session required", "UNAUTHENTICATED");

  const response = await fetch(`${SERVER_API_URL}/auth/me`, {
    method: "GET",
    headers: { cookie, accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  }).catch(() => {
    throw new EmailModuleError(503, "Unable to verify admin session", "AUTH_UNAVAILABLE");
  });

  if (!response.ok) throw new EmailModuleError(401, "Admin session expired or invalid", "UNAUTHENTICATED");
  const json = (await response.json().catch(() => null)) as { success?: boolean; data?: { user?: unknown } } | null;
  const user = json?.data?.user as Partial<EmailAdmin> | undefined;
  if (!json?.success || !user?.id || !user.email) throw new EmailModuleError(401, "Admin session expired or invalid", "UNAUTHENTICATED");
  if ((user as { status?: string }).status && (user as { status?: string }).status !== "active") throw new EmailModuleError(403, "Admin account is not active", "FORBIDDEN");
  const permissions = Array.isArray(user.permissions) ? user.permissions.filter((p): p is string => typeof p === "string") : [];
  if (!hasPermission(permissions, permission)) throw new EmailModuleError(403, `Missing permission: ${permission}`, "FORBIDDEN");
  return {
    id: String(user.id),
    name: String(user.name ?? ""),
    email: String(user.email).toLowerCase(),
    roleName: typeof (user as { roleName?: string }).roleName === "string" ? (user as { roleName?: string }).roleName : undefined,
    permissions,
  };
}

/** Same-origin + header CSRF protection for state-changing email routes. */
export function assertEmailCsrf(request: Request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
  const requestedWith = request.headers.get("x-requested-with") ?? "";
  if (!requestedWith) throw new EmailModuleError(403, "Missing CSRF header", "CSRF");
  const origin = request.headers.get("origin");
  if (origin) {
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new EmailModuleError(403, "Invalid origin", "CSRF");
    }
    if (originHost !== host) throw new EmailModuleError(403, "Cross-site request blocked", "CSRF");
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") throw new EmailModuleError(403, "Cross-site request blocked", "CSRF");
}

export function noStoreHeaders(extra: Record<string, string> = {}) {
  return {
    "cache-control": "no-store, no-cache, must-revalidate, private",
    "x-content-type-options": "nosniff",
    ...extra,
  };
}

export async function readJson(request: Request, maxBytes = 2_000_000): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new EmailModuleError(413, "Request is too large", "REQUEST_TOO_LARGE");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new EmailModuleError(413, "Request is too large", "REQUEST_TOO_LARGE");
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new EmailModuleError(400, "Invalid JSON", "INVALID_JSON");
  }
}

export function jsonError(error: unknown): Response {
  if (error instanceof EmailModuleError) {
    return Response.json({ success: false, message: error.message, code: error.code }, { status: error.status, headers: noStoreHeaders() });
  }
  const message = error instanceof Error && error.message ? safeErrorMessage(error.message) : "Email operation failed";
  return Response.json({ success: false, message, code: "EMAIL_OPERATION_FAILED" }, { status: 500, headers: noStoreHeaders() });
}

export function safeErrorMessage(message: string): string {
  // Never echo credentials, tokens, private email bodies or raw provider logs.
  return message.replace(/(password|token|secret|refresh|access|credential)=\S+/gi, "$1=[redacted]").slice(0, 240);
}
