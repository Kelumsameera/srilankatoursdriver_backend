export type EmailProviderName = "titan" | "gmail";

export type EmailAccountStatus = "connected" | "disconnected" | "error" | "pending";

export type EmailFolderKind =
  | "inbox"
  | "sent"
  | "drafts"
  | "starred"
  | "archive"
  | "spam"
  | "trash"
  | "all"
  | "custom";

export interface EmailAddress {
  name?: string;
  address: string;
}

export interface EmailAttachmentMeta {
  id?: string;
  providerAttachmentId?: string;
  filename: string;
  contentType: string;
  size: number;
  contentId?: string;
  inline: boolean;
}

export interface EmailAttachment extends EmailAttachmentMeta {
  content: Buffer;
}

export interface EmailFolder {
  id: string;
  name: string;
  path: string;
  kind: EmailFolderKind;
  specialUse?: string;
  total: number;
  unread: number;
  uidValidity?: string;
}

export interface EmailMessage {
  id: string;
  accountId: string;
  provider: EmailProviderName;
  folder: string;
  uid?: string;
  uidValidity?: string;
  messageId?: string;
  threadId?: string;
  subject: string;
  from: EmailAddress[];
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc?: EmailAddress[];
  date: string;
  snippet: string;
  html: string;
  text: string;
  read: boolean;
  starred: boolean;
  hasAttachments: boolean;
  attachments: EmailAttachmentMeta[];
  labels: string[];
  inReplyTo?: string;
  references: string[];
  classification?: EmailClassification;
}

export type EmailClassification =
  | "tour-inquiries"
  | "vehicle-bookings"
  | "airport-transfers"
  | "private-driver-inquiries"
  | "tour-packages"
  | "booking-confirmations"
  | "payment-related-inquiries"
  | "customer-complaints"
  | "general-inquiries"
  | "promotions"
  | "important"
  | "unclassified";

export interface EmailListResult {
  items: EmailMessage[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset?: number;
  uidValidity?: string;
}

export interface EmailProviderCapabilities {
  receiving: boolean;
  sending: boolean;
  reply: boolean;
  forward: boolean;
  drafts: boolean;
  customFolders: boolean;
  labels: boolean;
  starred: boolean;
  archive: boolean;
  spam: boolean;
  trashRestore: boolean;
  attachments: boolean;
  threading: boolean;
  search: boolean;
  sentSync: "provider" | "append" | "manual" | "none";
}

export interface SendEmailAttachment {
  filename: string;
  contentType: string;
  content: Buffer;
  cid?: string;
  inline?: boolean;
}

export interface SendEmailInput {
  from: EmailAddress;
  to: EmailAddress[];
  cc?: EmailAddress[];
  bcc?: EmailAddress[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: SendEmailAttachment[];
  messageId?: string;
  inReplyTo?: string;
  references?: string[];
  threadId?: string;
  headers?: Record<string, string>;
}

export interface SendEmailResult {
  /** SMTP/provider accepted the message; not proof of inbox delivery. */
  providerAccepted: boolean;
  messageId?: string;
  providerMessageId?: string;
  threadId?: string;
  appendedToSent: boolean;
  sentSync: EmailProviderCapabilities["sentSync"];
  /** Human-safe explanation when synchronization is incomplete. */
  syncWarning?: string;
}

export interface EmailProvider {
  readonly provider: EmailProviderName;
  readonly capabilities: EmailProviderCapabilities;
  listFolders(): Promise<EmailFolder[]>;
  listMessages(input: {
    folder: string;
    offset?: number;
    limit?: number;
    search?: string;
    since?: string;
    before?: string;
    unreadOnly?: boolean;
    starredOnly?: boolean;
    hasAttachment?: boolean;
    from?: string;
    to?: string;
    subject?: string;
  }): Promise<EmailListResult>;
  getMessage(input: { folder: string; id: string }): Promise<EmailMessage>;
  setRead(input: { folder: string; id: string; read: boolean }): Promise<void>;
  setStarred(input: { folder: string; id: string; starred: boolean }): Promise<void>;
  moveMessage(input: { folder: string; id: string; destination: string }): Promise<void>;
  archiveMessage(input: { folder: string; id: string }): Promise<void>;
  trashMessage(input: { folder: string; id: string }): Promise<void>;
  restoreMessage(input: { folder: string; id: string }): Promise<void>;
  deleteMessage(input: { folder: string; id: string }): Promise<void>;
  markSpam(input: { folder: string; id: string; spam: boolean }): Promise<void>;
  createFolder(name: string): Promise<EmailFolder>;
  renameFolder(input: { id: string; name: string }): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  sendMail(input: SendEmailInput): Promise<SendEmailResult>;
  getAttachment(input: { folder: string; messageId: string; attachmentId: string }): Promise<EmailAttachment>;
  testConnection(): Promise<{ ok: boolean; message: string }>;
  close(): Promise<void>;
}

export interface EmailAccountPublic {
  id: string;
  provider: EmailProviderName;
  emailAddress: string;
  displayName: string;
  status: EmailAccountStatus;
  connected: boolean;
  lastSyncAt?: string;
  lastSuccessfulSyncAt?: string;
  lastError?: string;
  unreadCount: number;
  signature?: EmailSignature;
  notificationPreferences: EmailNotificationPreferences;
  sendingIdentity?: string;
  appendSent?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailNotificationPreferences {
  newEmail: boolean;
  browser: boolean;
  sound: boolean;
  perAccount: boolean;
}

export interface EmailSignature {
  id?: string;
  accountId: string;
  name: string;
  businessName?: string;
  senderName?: string;
  jobTitle?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  socialLinks?: { label: string; url: string }[];
  html?: string;
  text?: string;
  autoSelect: boolean;
}

export interface EmailTemplate {
  id: string;
  accountId?: string;
  shared: boolean;
  name: string;
  subject: string;
  html: string;
  text: string;
  variables: string[];
  category?: EmailClassification;
  createdAt: string;
  updatedAt: string;
}

export interface EmailDraft {
  id: string;
  accountId: string;
  providerDraftId?: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  subject: string;
  html: string;
  text: string;
  attachments: Omit<EmailAttachmentMeta, "providerAttachmentId">[];
  inReplyTo?: string;
  references: string[];
  threadId?: string;
  status: "draft" | "sending" | "sent" | "failed";
  autoSavedAt?: string;
  createdAt: string;
  updatedAt: string;
}
