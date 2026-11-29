import "server-only";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { simpleParser, type ParsedMail, type AddressObject } from "mailparser";
import { buildRawMime, formatAddress, makeMessageId, safeReference } from "./mime";
import { safeAttachmentFilename, safeContentType, safeHeaderValue, sanitizeEmailHtml } from "./sanitize";
import type { EmailAddress, EmailAttachment, EmailAttachmentMeta, EmailFolder, EmailFolderKind, EmailListResult, EmailMessage, EmailProvider, SendEmailInput, SendEmailResult } from "./types";
import { titanConfig } from "./env";

export interface TitanAccountConfig {
  accountId: string;
  emailAddress: string;
  displayName: string;
  password: string;
  appendSent?: boolean;
}

function normalizeAddress(value: string | undefined, name?: string): EmailAddress {
  return { address: (value ?? "").trim().toLowerCase(), ...(name ? { name: safeHeaderValue(name, 120) } : {}) };
}

function flattenAddresses(input: AddressObject | AddressObject[] | undefined): EmailAddress[] {
  if (!input) return [];
  const list = Array.isArray(input) ? input : [input];
  const out: EmailAddress[] = [];
  for (const group of list) {
    for (const value of group.value ?? []) {
      if (!value.address) continue;
      out.push(normalizeAddress(value.address, value.name));
    }
  }
  return out;
}

function folderKind(path: string, specialUse?: string): EmailFolderKind {
  const s = `${specialUse ?? ""} ${path}`.toLowerCase();
  if (s.includes("inbox")) return "inbox";
  if (s.includes("sent") || s.includes("\\sent")) return "sent";
  if (s.includes("draft")) return "drafts";
  if (s.includes("flagged") || s.includes("starred")) return "starred";
  if (s.includes("archive")) return "archive";
  if (s.includes("junk") || s.includes("spam")) return "spam";
  if (s.includes("trash") || s.includes("deleted")) return "trash";
  if (s.includes("all")) return "all";
  return "custom";
}

function hasAttachments(structure: unknown): boolean {
  if (!structure || typeof structure !== "object") return false;
  const node = structure as { disposition?: string; childNodes?: unknown[]; attachment?: boolean };
  if (node.disposition === "attachment" || node.attachment) return true;
  return (node.childNodes ?? []).some(hasAttachments);
}

export class TitanEmailProvider implements EmailProvider {
  readonly provider = "titan" as const;
  readonly capabilities = {
    receiving: true,
    sending: true,
    reply: true,
    forward: true,
    drafts: true,
    customFolders: true,
    labels: false,
    starred: true,
    archive: true,
    spam: true,
    trashRestore: true,
    attachments: true,
    threading: true,
    search: true,
    sentSync: "append" as const,
  };

  constructor(private readonly account: TitanAccountConfig) {}

  private async withImap<T>(fn: (client: ImapFlow) => Promise<T>): Promise<T> {
    const config = titanConfig();
    const client = new ImapFlow({
      host: config.imapHost,
      port: config.imapPort,
      secure: true,
      auth: { user: this.account.emailAddress, pass: this.account.password },
      logger: false,
      tls: { rejectUnauthorized: true },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
    await client.connect();
    try {
      return await fn(client);
    } finally {
      await client.logout().catch(() => undefined);
    }
  }

  private async withMailbox<T>(mailbox: string, fn: (client: ImapFlow) => Promise<T>, readOnly = false): Promise<T> {
    return this.withImap(async (client) => {
      const lock = await client.getMailboxLock(mailbox, { readOnly });
      try {
        return await fn(client);
      } finally {
        lock.release();
      }
    });
  }

  async listFolders(): Promise<EmailFolder[]> {
    return this.withImap(async (client) => {
      const mailboxes = await client.list();
      const folders: EmailFolder[] = [];
      for (const mailbox of mailboxes) {
        const path = mailbox.path ?? mailbox.name;
        let total = 0;
        let unread = 0;
        let uidValidity: string | undefined;
        try {
          const status = await client.status(path, { messages: true, unseen: true, uidValidity: true });
          if (status) {
            total = Number(status.messages ?? 0);
            unread = Number(status.unseen ?? 0);
            uidValidity = status.uidValidity ? String(status.uidValidity) : undefined;
          }
        } catch {
          // Folder listing still works if STATUS is unsupported for a folder.
        }
        folders.push({
          id: path,
          name: mailbox.name,
          path,
          kind: folderKind(path, mailbox.specialUse),
          ...(mailbox.specialUse ? { specialUse: mailbox.specialUse } : {}),
          total,
          unread,
          ...(uidValidity ? { uidValidity } : {}),
        });
      }
      return folders;
    });
  }

  async listMessages(input: Parameters<EmailProvider["listMessages"]>[0]): Promise<EmailListResult> {
    const folder = input.folder || "INBOX";
    const offset = Math.max(0, input.offset ?? 0);
    const limit = Math.min(100, Math.max(1, input.limit ?? 25));
    return this.withMailbox(folder, async (client) => {
      const query: Record<string, unknown> = {};
      if (input.unreadOnly) query.seen = false;
      if (input.starredOnly) query.flagged = true;
      if (input.since) query.since = new Date(input.since);
      if (input.before) query.before = new Date(input.before);
      if (input.from) query.from = input.from;
      if (input.to) query.to = input.to;
      if (input.subject) query.subject = input.subject;
      if (input.hasAttachment) query.header = { "Content-Type": "multipart/mixed" };
      if (input.search) query.text = input.search;
      const uids = await client.search(query, { uid: true });
      const allUids = Array.isArray(uids) ? uids.map(Number).filter(Number.isFinite).sort((a, b) => b - a) : [];
      const selected = allUids.slice(offset, offset + limit);
      const items: EmailMessage[] = [];
      const uidValidity = client.mailbox && typeof client.mailbox !== "boolean" ? String((client.mailbox as { uidValidity?: unknown }).uidValidity ?? "") : "";
      if (selected.length) {
        for await (const message of client.fetch(selected, { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true }, { uid: true })) {
          const envelope = (message as { envelope?: { subject?: string; messageId?: string; from?: AddressObject[]; to?: AddressObject[]; cc?: AddressObject[]; bcc?: AddressObject[]; date?: Date; inReplyTo?: string; references?: string[] } }).envelope;
          const flags = ((message as { flags?: Set<string> }).flags ?? new Set<string>());
          const uid = String((message as { uid?: number }).uid ?? "");
          const id = `${uidValidity || "uid"}:${uid}`;
          const references = Array.isArray(envelope?.references) ? envelope.references : [];
          items.push({
            id,
            accountId: this.account.accountId,
            provider: "titan",
            folder,
            uid,
            ...(uidValidity ? { uidValidity } : {}),
            ...(envelope?.messageId ? { messageId: envelope.messageId } : {}),
            threadId: envelope?.messageId ?? id,
            subject: envelope?.subject ?? "",
            from: flattenAddresses(envelope?.from),
            to: flattenAddresses(envelope?.to),
            cc: flattenAddresses(envelope?.cc),
            date: (envelope?.date ?? (message as { internalDate?: Date }).internalDate ?? new Date(0)).toISOString(),
            snippet: "",
            html: "",
            text: "",
            read: flags.has("\\Seen"),
            starred: flags.has("\\Flagged"),
            hasAttachments: hasAttachments((message as { bodyStructure?: unknown }).bodyStructure),
            attachments: [],
            labels: [...flags].filter((flag) => !flag.startsWith("\\")).map(String),
            ...(envelope?.inReplyTo ? { inReplyTo: envelope.inReplyTo } : {}),
            references,
          });
        }
      }
      items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      return { items, total: allUids.length, offset, limit, hasMore: offset + limit < allUids.length, ...(offset + limit < allUids.length ? { nextOffset: offset + limit } : {}), ...(uidValidity ? { uidValidity } : {}) };
    }, true);
  }

  async getMessage(input: { folder: string; id: string }): Promise<EmailMessage> {
    const { folder, id } = input;
    const uid = uidFromId(id);
    return this.withMailbox(folder, async (client) => {
      const message = await client.fetchOne(uid, { uid: true, envelope: true, flags: true, bodyStructure: true, source: true, internalDate: true }, { uid: true });
      if (!message) throw new Error("Message not found");
      const source = (message as { source?: Buffer }).source;
      const parsed: ParsedMail = await simpleParser(source ?? Buffer.from(""));
      const envelope = (message as { envelope?: { subject?: string; messageId?: string; inReplyTo?: string; references?: string[] } }).envelope;
      const flags = ((message as { flags?: Set<string> }).flags ?? new Set<string>());
      const uidValidity = client.mailbox && typeof client.mailbox !== "boolean" ? String((client.mailbox as { uidValidity?: unknown }).uidValidity ?? "") : "";
      const attachments: EmailAttachmentMeta[] = (parsed.attachments ?? []).map((attachment, index) => ({
        id: `att-${index}`,
        filename: safeAttachmentFilename(attachment.filename ?? `attachment-${index}`),
        contentType: safeContentType(attachment.contentType),
        size: attachment.size ?? attachment.content?.length ?? 0,
        ...(attachment.contentId ? { contentId: attachment.contentId } : {}),
        inline: attachment.contentDisposition === "inline" || Boolean(attachment.related),
      }));
      const html = sanitizeEmailHtml(typeof parsed.html === "string" ? parsed.html : "", { allowRemoteImages: false, allowCid: true });
      const text = parsed.text ?? "";
      return {
        id: `${uidValidity || "uid"}:${uid}`,
        accountId: this.account.accountId,
        provider: "titan",
        folder,
        uid,
        ...(uidValidity ? { uidValidity } : {}),
        ...(envelope?.messageId ? { messageId: envelope.messageId } : {}),
        threadId: envelope?.messageId ?? id,
        subject: parsed.subject ?? envelope?.subject ?? "",
        from: flattenAddresses(parsed.from),
        to: flattenAddresses(parsed.to),
        cc: flattenAddresses(parsed.cc),
        bcc: flattenAddresses(parsed.bcc),
        date: (parsed.date ?? new Date(0)).toISOString(),
        snippet: text.slice(0, 240),
        html,
        text,
        read: flags.has("\\Seen"),
        starred: flags.has("\\Flagged"),
        hasAttachments: attachments.length > 0,
        attachments,
        labels: [...flags].filter((flag) => !flag.startsWith("\\")).map(String),
        ...(envelope?.inReplyTo ? { inReplyTo: envelope.inReplyTo } : {}),
        references: Array.isArray(envelope?.references) ? envelope.references : [],
      };
    }, true);
  }

  async setRead(input: { folder: string; id: string; read: boolean }): Promise<void> {
    await this.withMailbox(input.folder, async (client) => {
      const uid = uidFromId(input.id);
      if (input.read) await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
      else await client.messageFlagsRemove(uid, ["\\Seen"], { uid: true });
    });
  }

  async setStarred(input: { folder: string; id: string; starred: boolean }): Promise<void> {
    await this.withMailbox(input.folder, async (client) => {
      const uid = uidFromId(input.id);
      if (input.starred) await client.messageFlagsAdd(uid, ["\\Flagged"], { uid: true });
      else await client.messageFlagsRemove(uid, ["\\Flagged"], { uid: true });
    });
  }

  async moveMessage(input: { folder: string; id: string; destination: string }): Promise<void> {
    await this.withMailbox(input.folder, async (client) => {
      await client.messageMove(uidFromId(input.id), input.destination, { uid: true });
    });
  }

  private async findFolder(kinds: string[]): Promise<string | null> {
    const folders = await this.listFolders();
    const match = folders.find((folder) => kinds.includes(folder.kind) || kinds.some((kind) => folder.path.toLowerCase().includes(kind)));
    return match?.path ?? null;
  }

  async archiveMessage(input: { folder: string; id: string }): Promise<void> {
    const destination = (await this.findFolder(["archive", "all"])) ?? "Archive";
    await this.moveMessage({ folder: input.folder, id: input.id, destination });
  }

  async trashMessage(input: { folder: string; id: string }): Promise<void> {
    const destination = (await this.findFolder(["trash"])) ?? "Trash";
    await this.moveMessage({ folder: input.folder, id: input.id, destination });
  }

  async restoreMessage(input: { folder: string; id: string }): Promise<void> {
    await this.moveMessage({ folder: input.folder, id: input.id, destination: "INBOX" });
  }

  async deleteMessage(input: { folder: string; id: string }): Promise<void> {
    const inTrash = input.folder.toLowerCase().includes("trash") || input.folder.toLowerCase().includes("deleted");
    if (!inTrash) {
      await this.trashMessage(input);
      return;
    }
    await this.withMailbox(input.folder, async (client) => {
      await client.messageDelete(uidFromId(input.id), { uid: true });
    });
  }

  async markSpam(input: { folder: string; id: string; spam: boolean }): Promise<void> {
    const destination = input.spam ? ((await this.findFolder(["spam", "junk"])) ?? "Junk") : "INBOX";
    await this.moveMessage({ folder: input.folder, id: input.id, destination });
  }

  async createFolder(name: string): Promise<EmailFolder> {
    const path = safeHeaderValue(name, 120).replace(/[\\/]/g, " ");
    await this.withImap(async (client) => client.mailboxCreate(path));
    return { id: path, name: path, path, kind: "custom", total: 0, unread: 0 };
  }

  async renameFolder(input: { id: string; name: string }): Promise<void> {
    const path = safeHeaderValue(input.name, 120).replace(/[\\/]/g, " ");
    await this.withImap(async (client) => client.mailboxRename(input.id, path));
  }

  async deleteFolder(id: string): Promise<void> {
    await this.withImap(async (client) => client.mailboxDelete(id));
  }

  async sendMail(input: SendEmailInput): Promise<SendEmailResult> {
    const config = titanConfig();
    const transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: true,
      auth: { user: this.account.emailAddress, pass: this.account.password },
      tls: { rejectUnauthorized: true },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    const subject = safeHeaderValue(input.subject, 998);
    const messageId = input.messageId ? safeReference(input.messageId) : makeMessageId();
    const mail = {
      from: formatAddress(input.from),
      to: input.to.map(formatAddress).join(", "),
      ...(input.cc?.length ? { cc: input.cc.map(formatAddress).join(", ") } : {}),
      ...(input.bcc?.length ? { bcc: input.bcc.map(formatAddress).join(", ") } : {}),
      subject,
      text: input.text ?? "",
      ...(input.html ? { html: input.html } : {}),
      messageId,
      ...(input.inReplyTo ? { inReplyTo: safeReference(input.inReplyTo) } : {}),
      ...(input.references?.length ? { references: input.references.map(safeReference) } : {}),
      attachments: (input.attachments ?? []).map((attachment) => ({ filename: safeAttachmentFilename(attachment.filename), contentType: safeContentType(attachment.contentType), content: attachment.content, ...(attachment.cid ? { cid: safeHeaderValue(attachment.cid, 998) } : {}), ...(attachment.inline ? { contentDisposition: "inline" as const } : {}) })),
      disableFileAccess: true,
      disableUrlAccess: true,
    };
    const info = await transporter.sendMail(mail);
    const accepted = new Set(((info.accepted ?? []) as (string | { address?: string })[]).map((value) => String(typeof value === "object" ? value.address ?? "" : value).toLowerCase()));
    const rejected = ((info.rejected ?? []) as (string | { address?: string })[]).map((value) => String(typeof value === "object" ? value.address ?? "" : value).toLowerCase());
    const intended = [...input.to, ...(input.cc ?? []), ...(input.bcc ?? [])].map((address) => address.address.toLowerCase());
    const providerAccepted = rejected.length === 0 && intended.every((address) => accepted.has(address));
    let appendedToSent = false;
    let syncWarning: string | undefined;
    if (providerAccepted && this.account.appendSent) {
      try {
        const raw = await buildRawMime({ ...input, messageId });
        const sentFolder = await this.findFolder(["sent"]);
        await this.withMailbox(sentFolder ?? "Sent", async (client) => client.append(sentFolder ?? "Sent", raw, ["\\Seen"], new Date()), false);
        appendedToSent = true;
      } catch {
        syncWarning = "Message sent, but Sent folder synchronization could not be confirmed";
      }
    } else if (providerAccepted && !this.account.appendSent) {
      syncWarning = "Message sent; Sent folder synchronization is provider-dependent or disabled";
    }
    return { providerAccepted, messageId, appendedToSent, sentSync: "append", ...(syncWarning ? { syncWarning } : {}) };
  }

  async getAttachment(input: { folder: string; messageId: string; attachmentId: string }): Promise<EmailAttachment> {
    const { folder, messageId, attachmentId } = input;
    const uid = uidFromId(messageId);
    return this.withMailbox(folder, async (client) => {
      const message = await client.fetchOne(uid, { uid: true, source: true }, { uid: true });
      if (!message) throw new Error("Message not found");
      const parsed = await simpleParser((message as { source?: Buffer }).source ?? Buffer.from(""));
      const match = /^att-(\d+)$/.exec(attachmentId);
      const index = match ? Number(match[1]) : -1;
      const attachment = (parsed.attachments ?? [])[index];
      if (!attachment) throw new Error("Attachment not found");
      return {
        id: attachmentId,
        filename: safeAttachmentFilename(attachment.filename ?? "attachment"),
        contentType: safeContentType(attachment.contentType),
        size: attachment.content.length,
        ...(attachment.contentId ? { contentId: attachment.contentId } : {}),
        inline: attachment.contentDisposition === "inline" || Boolean(attachment.related),
        content: attachment.content,
      };
    }, true);
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      await this.withImap(async (client) => client.list());
      const config = titanConfig();
      const transporter = nodemailer.createTransport({ host: config.smtpHost, port: config.smtpPort, secure: true, auth: { user: this.account.emailAddress, pass: this.account.password }, tls: { rejectUnauthorized: true }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 });
      await transporter.verify();
      return { ok: true, message: "Titan IMAP and SMTP connection and authentication succeeded" };
    } catch {
      return { ok: false, message: "Titan connection failed; check host, TLS, app password, third-party access and network restrictions" };
    }
  }

  async close(): Promise<void> {}
}

export function uidFromId(id: string): string {
  const uid = id.includes(":") ? id.split(":").pop() ?? id : id;
  if (!/^\d+$/.test(uid)) throw new Error("Invalid message identifier");
  return uid;
}
