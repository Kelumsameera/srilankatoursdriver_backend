import "server-only";
import { OAuth2Client } from "google-auth-library";
import { buildRawMime } from "./mime";
import { parseEmailAddresses, safeAttachmentFilename, safeContentType, sanitizeEmailHtml } from "./sanitize";
import type { EmailAddress, EmailAttachment, EmailAttachmentMeta, EmailFolder, EmailFolderKind, EmailListResult, EmailMessage, EmailProvider, SendEmailInput, SendEmailResult } from "./types";
import { googleOAuthConfig } from "./env";

interface GmailLabel {
  id: string;
  name: string;
  type?: string;
  messagesTotal?: number;
  messagesUnread?: number;
}

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailBody {
  attachmentId?: string;
  size?: number;
  data?: string;
}

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: GmailBody;
  parts?: GmailPart[];
}

interface GmailMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

function kindForLabel(label: string): EmailFolderKind {
  const upper = label.toUpperCase();
  if (upper === "INBOX") return "inbox";
  if (upper === "SENT") return "sent";
  if (upper === "DRAFT" || upper === "DRAFTS") return "drafts";
  if (upper === "STARRED") return "starred";
  if (upper === "SPAM") return "spam";
  if (upper === "TRASH") return "trash";
  if (upper === "ALL" || upper === "ALL_MAIL") return "all";
  if (upper === "ARCHIVE") return "archive";
  return "custom";
}

function header(message: GmailMessage, name: string): string {
  return message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function addresses(value: string): EmailAddress[] {
  try {
    return parseEmailAddresses(value);
  } catch {
    return [];
  }
}

function decodeBase64Url(value: string | undefined): string {
  if (!value) return "";
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function collectParts(part: GmailPart | undefined, predicate: (part: GmailPart) => boolean): GmailPart[] {
  if (!part) return [];
  const children = (part.parts ?? []).flatMap((child) => collectParts(child, predicate));
  return predicate(part) ? [part, ...children] : children;
}

function extractBody(message: GmailMessage, mimeType: string): string {
  const part = collectParts(message.payload, (p) => p.mimeType === mimeType && Boolean(p.body?.data))[0];
  return decodeBase64Url(part?.body?.data);
}

function attachmentMetas(message: GmailMessage): EmailAttachmentMeta[] {
  return collectParts(message.payload, (p) => Boolean(p.filename) || Boolean(p.body?.attachmentId)).map((part, index) => ({
    id: part.body?.attachmentId ?? `att-${index}`,
    providerAttachmentId: part.body?.attachmentId,
    filename: safeAttachmentFilename(part.filename ?? `attachment-${index}`),
    contentType: safeContentType(part.mimeType),
    size: part.body?.size ?? 0,
    inline: header(message, "Content-Disposition").toLowerCase().includes("inline") || Boolean(part.partId && header(message, "Content-ID")),
  }));
}

export class GmailEmailProvider implements EmailProvider {
  readonly provider = "gmail" as const;
  readonly capabilities = {
    receiving: true,
    sending: true,
    reply: true,
    forward: true,
    drafts: true,
    customFolders: true,
    labels: true,
    starred: true,
    archive: true,
    spam: true,
    trashRestore: true,
    attachments: true,
    threading: true,
    search: true,
    sentSync: "provider" as const,
  };

  private oauth2Client(): OAuth2Client {
    const config = googleOAuthConfig();
    const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
    return client;
  }

  constructor(private readonly account: { accountId: string; emailAddress: string; displayName: string; refreshToken: string }) {}

  private async accessToken(): Promise<string> {
    const client = this.oauth2Client();
    client.setCredentials({ refresh_token: this.account.refreshToken });
    const token = await client.getAccessToken();
    if (!token.token) throw new Error("Unable to refresh Gmail access token");
    return token.token;
  }

  private async api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const accessToken = await this.accessToken();
    const response = await fetch(`${GMAIL_API}${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json", ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Gmail API request failed (${response.status})`);
    if (response.status === 204) return null as T;
    return response.json() as Promise<T>;
  }

  async listFolders(): Promise<EmailFolder[]> {
    const labels = await this.api<{ labels?: GmailLabel[] }>("/labels");
    const folders = await Promise.all((labels.labels ?? []).map(async (label) => {
      let total = label.messagesTotal ?? 0;
      let unread = label.messagesUnread ?? 0;
      try {
        const full = await this.api<GmailLabel>(`/labels/${encodeURIComponent(label.id)}`);
        total = full.messagesTotal ?? total;
        unread = full.messagesUnread ?? unread;
      } catch {
        // Keep partial listing.
      }
      return { id: label.id, name: label.name, path: label.id, kind: kindForLabel(label.id || label.name), total, unread };
    }));
    return folders.sort((a, b) => a.name.localeCompare(b.name));
  }

  async listMessages(input: Parameters<EmailProvider["listMessages"]>[0]): Promise<EmailListResult> {
    const offset = Math.max(0, input.offset ?? 0);
    const limit = Math.min(100, Math.max(1, input.limit ?? 25));
    const query = gmailQuery(input);
    const list = await this.api<{ messages?: { id: string }[]; resultSizeEstimate?: number; nextPageToken?: string }>(`/messages?maxResults=${offset + limit}&q=${encodeURIComponent(query)}`);
    const ids = (list.messages ?? []).slice(offset, offset + limit);
    const items = await Promise.all(ids.map((message) => this.getMessage({ folder: input.folder || "INBOX", id: message.id })));
    return { items, total: list.resultSizeEstimate ?? items.length + offset, offset, limit, hasMore: Boolean(list.nextPageToken), ...(list.nextPageToken ? { nextOffset: offset + limit } : {}) };
  }

  async getMessage(input: { folder: string; id: string }): Promise<EmailMessage> {
    const message = await this.api<GmailMessage>(`/messages/${encodeURIComponent(input.id)}?format=full`);
    const htmlRaw = extractBody(message, "text/html");
    const text = extractBody(message, "text/plain");
    const attachments = attachmentMetas(message);
    const references = header(message, "References").split(/\s+/).filter(Boolean);
    const messageId = header(message, "Message-ID") || header(message, "Message-Id");
    const inReplyTo = header(message, "In-Reply-To");
    return {
      id: message.id,
      accountId: this.account.accountId,
      provider: "gmail",
      folder: input.folder,
      uid: message.id,
      ...(messageId ? { messageId } : {}),
      ...(message.threadId ? { threadId: message.threadId } : {}),
      subject: header(message, "Subject"),
      from: addresses(header(message, "From")),
      to: addresses(header(message, "To")),
      cc: addresses(header(message, "Cc")),
      bcc: addresses(header(message, "Bcc")),
      date: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : new Date(0).toISOString(),
      snippet: message.snippet ?? "",
      html: sanitizeEmailHtml(htmlRaw, { allowRemoteImages: false, allowCid: true }),
      text,
      read: !(message.labelIds ?? []).includes("UNREAD"),
      starred: (message.labelIds ?? []).includes("STARRED"),
      hasAttachments: attachments.length > 0,
      attachments,
      labels: message.labelIds ?? [],
      ...(inReplyTo ? { inReplyTo } : {}),
      references,
    };
  }

  private async modify(id: string, body: { addLabelIds?: string[]; removeLabelIds?: string[] }) {
    await this.api(`/messages/${encodeURIComponent(id)}/modify`, { method: "POST", body });
  }

  async setRead(input: { folder: string; id: string; read: boolean }): Promise<void> {
    await this.modify(input.id, input.read ? { removeLabelIds: ["UNREAD"] } : { addLabelIds: ["UNREAD"] });
  }

  async setStarred(input: { folder: string; id: string; starred: boolean }): Promise<void> {
    await this.modify(input.id, input.starred ? { addLabelIds: ["STARRED"] } : { removeLabelIds: ["STARRED"] });
  }

  async moveMessage(input: { folder: string; id: string; destination: string }): Promise<void> {
    const remove = input.folder && input.folder !== input.destination && !["STARRED", "UNREAD"].includes(input.folder) ? [input.folder] : [];
    await this.modify(input.id, { addLabelIds: [input.destination], removeLabelIds: remove });
  }

  async archiveMessage(input: { folder: string; id: string }): Promise<void> {
    await this.modify(input.id, { removeLabelIds: ["INBOX"] });
  }

  async trashMessage(input: { folder: string; id: string }): Promise<void> {
    await this.api(`/messages/${encodeURIComponent(input.id)}/trash`, { method: "POST", body: {} });
  }

  async restoreMessage(input: { folder: string; id: string }): Promise<void> {
    await this.api(`/messages/${encodeURIComponent(input.id)}/untrash`, { method: "POST", body: {} });
    await this.modify(input.id, { addLabelIds: ["INBOX"] });
  }

  async deleteMessage(input: { folder: string; id: string }): Promise<void> {
    // Permanent deletion is only called after explicit UI confirmation; trash is preferred.
    await this.api(`/messages/${encodeURIComponent(input.id)}`, { method: "DELETE" });
  }

  async markSpam(input: { folder: string; id: string; spam: boolean }): Promise<void> {
    await this.modify(input.id, input.spam ? { addLabelIds: ["SPAM"], removeLabelIds: ["INBOX"] } : { removeLabelIds: ["SPAM"], addLabelIds: ["INBOX"] });
  }

  async createFolder(name: string): Promise<EmailFolder> {
    const label = await this.api<GmailLabel>("/labels", { method: "POST", body: { name, labelListVisibility: "labelShow", messageListVisibility: "show" } });
    return { id: label.id, name: label.name, path: label.id, kind: "custom", total: 0, unread: 0 };
  }

  async renameFolder(input: { id: string; name: string }): Promise<void> {
    await this.api(`/labels/${encodeURIComponent(input.id)}`, { method: "PATCH", body: { name: input.name } });
  }

  async deleteFolder(id: string): Promise<void> {
    await this.api(`/labels/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async sendMail(input: SendEmailInput): Promise<SendEmailResult> {
    const raw = await buildRawMime(input);
    const sent = await this.api<{ id?: string; threadId?: string; labelIds?: string[] }>("/messages/send", { method: "POST", body: { raw: raw.toString("base64url"), ...(input.threadId ? { threadId: input.threadId } : {}) } });
    return { providerAccepted: true, ...(sent.id ? { providerMessageId: sent.id } : {}), ...(sent.threadId ? { threadId: sent.threadId } : {}), appendedToSent: true, sentSync: "provider" };
  }

  async getAttachment(input: { folder: string; messageId: string; attachmentId: string }): Promise<EmailAttachment> {
    const result = await this.api<{ data?: string; size?: number }>(`/messages/${encodeURIComponent(input.messageId)}/attachments/${encodeURIComponent(input.attachmentId)}`);
    const message = await this.getMessage({ folder: input.folder, id: input.messageId });
    const meta = message.attachments.find((attachment) => attachment.id === input.attachmentId || attachment.providerAttachmentId === input.attachmentId);
    const content = Buffer.from((result.data ?? "").replace(/-/g, "+").replace(/_/g, "/"), "base64");
    return { id: input.attachmentId, providerAttachmentId: input.attachmentId, filename: meta?.filename ?? "attachment", contentType: meta?.contentType ?? "application/octet-stream", size: result.size ?? content.length, inline: meta?.inline ?? false, content };
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      const profile = await this.api<{ emailAddress?: string }>("/profile");
      if (profile.emailAddress && profile.emailAddress.toLowerCase() !== this.account.emailAddress.toLowerCase()) return { ok: false, message: "Connected Gmail identity does not match srilankatoursdriver@gmail.com" };
      return { ok: true, message: "Gmail API connection and token refresh succeeded" };
    } catch {
      return { ok: false, message: "Gmail connection failed; check OAuth scopes, token revocation and API access" };
    }
  }

  async close(): Promise<void> {}
}

function gmailQuery(input: Parameters<EmailProvider["listMessages"]>[0]): string {
  const parts: string[] = [];
  const folder = (input.folder || "INBOX").toUpperCase();
  if (folder && folder !== "ALL") parts.push(`label:${folder}`);
  if (input.search) parts.push(input.search.replace(/["\r\n]/g, " "));
  if (input.unreadOnly) parts.push("is:unread");
  if (input.starredOnly) parts.push("is:starred");
  if (input.hasAttachment) parts.push("has:attachment");
  if (input.from) parts.push(`from:${sanitizeQuery(input.from)}`);
  if (input.to) parts.push(`to:${sanitizeQuery(input.to)}`);
  if (input.subject) parts.push(`subject:${sanitizeQuery(input.subject)}`);
  if (input.since) parts.push(`after:${new Date(input.since).toISOString().slice(0, 10)}`);
  if (input.before) parts.push(`before:${new Date(input.before).toISOString().slice(0, 10)}`);
  return parts.join(" ");
}

function sanitizeQuery(value: string): string {
  return value.replace(/["\r\n]/g, " ").trim();
}
