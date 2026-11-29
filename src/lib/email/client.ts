export class EmailApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "EmailApiError";
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; form?: FormData } = {}): Promise<T> {
  const response = await fetch(`/api/admin/email${path}`, {
    method: init.method ?? "GET",
    credentials: "include",
    headers: {
      accept: "application/json",
      "x-requested-with": "sltd-admin-email",
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    cache: "no-store",
  });
  const json = (await response.json().catch(() => null)) as { success?: boolean; data?: T; message?: string; code?: string } | null;
  if (!response.ok || !json?.success) throw new EmailApiError(response.status, json?.message ?? `Email request failed (${response.status})`, json?.code);
  return json.data as T;
}

export const emailApi = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>(path, { method: "POST", body: body ?? {}, headers }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  postForm: <T>(path: string, form: FormData, headers?: Record<string, string>) => request<T>(path, { method: "POST", form, headers }),
};
