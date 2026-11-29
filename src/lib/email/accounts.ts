import "server-only";
import { randomUUID } from "node:crypto";
import { decryptSecret, encryptSecret } from "./crypto";
import { emailCollection, ensureEmailIndexes } from "./mongo";
import { normalizeEmailAddress, safeHeaderValue } from "./sanitize";
import type { EmailAccountPublic, EmailNotificationPreferences, EmailProviderName, EmailSignature, EmailAccountStatus } from "./types";
import { TITAN_EMAIL, GMAIL_EMAIL } from "./env";

export interface EmailAccountDocument {
  _id: string;
  provider: EmailProviderName;
  emailAddress: string;
  displayName: string;
  status: EmailAccountStatus;
  credentialsEncrypted?: string;
  lastSyncAt?: Date;
  lastSuccessfulSyncAt?: Date;
  lastError?: string;
  unreadCount?: number;
  notificationPreferences?: EmailNotificationPreferences;
  sendingIdentity?: string;
  appendSent?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DEFAULT_NOTIFICATIONS: EmailNotificationPreferences = { newEmail: true, browser: false, sound: false, perAccount: true };

export async function ensureDefaultAccounts() {
  await ensureEmailIndexes();
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  const now = new Date();
  await Promise.all([
    collection.updateOne(
      { provider: "titan", emailAddress: TITAN_EMAIL },
      { $setOnInsert: { _id: randomUUID(), provider: "titan", emailAddress: TITAN_EMAIL, displayName: "Sri Lanka Tours Driver", status: "disconnected", unreadCount: 0, notificationPreferences: DEFAULT_NOTIFICATIONS, sendingIdentity: TITAN_EMAIL, appendSent: false, createdAt: now, updatedAt: now } },
      { upsert: true },
    ),
    collection.updateOne(
      { provider: "gmail", emailAddress: GMAIL_EMAIL },
      { $setOnInsert: { _id: randomUUID(), provider: "gmail", emailAddress: GMAIL_EMAIL, displayName: "Sri Lanka Tours Driver", status: "disconnected", unreadCount: 0, notificationPreferences: DEFAULT_NOTIFICATIONS, sendingIdentity: GMAIL_EMAIL, appendSent: false, createdAt: now, updatedAt: now } },
      { upsert: true },
    ),
  ]);
}

export async function listAccounts(): Promise<EmailAccountPublic[]> {
  await ensureDefaultAccounts();
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  const docs = await collection.find({}).sort({ provider: 1, emailAddress: 1 }).toArray();
  return Promise.all(docs.map(toPublicAccount));
}

export async function getAccountDocument(accountId: string): Promise<EmailAccountDocument | null> {
  await ensureEmailIndexes();
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  return collection.findOne({ _id: accountId });
}

export async function requireAccount(accountId: string): Promise<EmailAccountDocument> {
  const account = await getAccountDocument(accountId);
  if (!account) throw new Error("Email account not found");
  return account;
}

export async function toPublicAccount(account: EmailAccountDocument): Promise<EmailAccountPublic> {
  const signatures = await emailCollection<EmailSignature & { _id?: string }>("email_signatures");
  const signature = await signatures.findOne({ accountId: account._id });
  return {
    id: account._id,
    provider: account.provider,
    emailAddress: account.emailAddress,
    displayName: account.displayName,
    status: account.status,
    connected: account.status === "connected" && Boolean(account.credentialsEncrypted),
    ...(account.lastSyncAt ? { lastSyncAt: account.lastSyncAt.toISOString() } : {}),
    ...(account.lastSuccessfulSyncAt ? { lastSuccessfulSyncAt: account.lastSuccessfulSyncAt.toISOString() } : {}),
    ...(account.lastError ? { lastError: account.lastError } : {}),
    unreadCount: account.unreadCount ?? 0,
    ...(signature ? { signature } : {}),
    notificationPreferences: account.notificationPreferences ?? DEFAULT_NOTIFICATIONS,
    ...(account.sendingIdentity ? { sendingIdentity: account.sendingIdentity } : { sendingIdentity: account.emailAddress }),
    appendSent: account.appendSent ?? false,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export async function createTitanAccount(input: { emailAddress: string; displayName?: string; password: string; appendSent?: boolean }): Promise<EmailAccountPublic> {
  await ensureEmailIndexes();
  const emailAddress = normalizeEmailAddress(input.emailAddress);
  const displayName = safeHeaderValue(input.displayName || "Sri Lanka Tours Driver", 120);
  if (!input.password) throw new Error("Titan mailbox password or application password is required");
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  const now = new Date();
  const doc: EmailAccountDocument = {
    _id: randomUUID(),
    provider: "titan",
    emailAddress,
    displayName,
    status: "pending",
    credentialsEncrypted: encryptSecret(JSON.stringify({ password: input.password })),
    unreadCount: 0,
    notificationPreferences: DEFAULT_NOTIFICATIONS,
    sendingIdentity: emailAddress,
    appendSent: input.appendSent === true,
    createdAt: now,
    updatedAt: now,
  };
  await collection.insertOne(doc as never);
  return toPublicAccount(doc);
}

export async function updateTitanAccount(accountId: string, input: { displayName?: string; password?: string; appendSent?: boolean }): Promise<EmailAccountPublic> {
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  const account = await requireAccount(accountId);
  if (account.provider !== "titan") throw new Error("Not a Titan account");
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (input.displayName !== undefined) set.displayName = safeHeaderValue(input.displayName, 120);
  if (input.appendSent !== undefined) set.appendSent = input.appendSent === true;
  if (input.password !== undefined) {
    if (!input.password) throw new Error("Titan password cannot be empty; use disconnect to remove credentials");
    set.credentialsEncrypted = encryptSecret(JSON.stringify({ password: input.password }));
    set.status = "pending";
    set.lastError = undefined;
  }
  await collection.updateOne({ _id: accountId }, { $set: set });
  return toPublicAccount((await requireAccount(accountId)));
}

export async function setAccountStatus(accountId: string, status: EmailAccountStatus, error?: string) {
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  const set: Record<string, unknown> = { status, updatedAt: new Date(), lastError: error };
  if (status === "connected") {
    set.lastSyncAt = new Date();
    set.lastSuccessfulSyncAt = new Date();
  }
  await collection.updateOne({ _id: accountId }, { $set: set });
}

export async function updateAccountPreferences(accountId: string, preferences: Partial<EmailNotificationPreferences>) {
  const account = await requireAccount(accountId);
  const merged = { ...(account.notificationPreferences ?? DEFAULT_NOTIFICATIONS), ...preferences };
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  await collection.updateOne({ _id: accountId }, { $set: { notificationPreferences: merged, updatedAt: new Date() } });
}

export async function setAccountUnread(accountId: string, unreadCount: number) {
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  await collection.updateOne({ _id: accountId }, { $set: { unreadCount, updatedAt: new Date() } });
}

export async function disconnectAccount(accountId: string, revoke?: (refreshToken: string) => Promise<void>) {
  const account = await requireAccount(accountId);
  let refreshToken: string | undefined;
  if (account.provider === "gmail" && account.credentialsEncrypted) {
    try {
      const parsed = JSON.parse(decryptSecret(account.credentialsEncrypted)) as { refreshToken?: string };
      refreshToken = parsed.refreshToken;
    } catch {
      refreshToken = undefined;
    }
  }
  if (refreshToken && revoke) await revoke(refreshToken).catch(() => undefined);
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  await collection.updateOne({ _id: accountId }, { $set: { status: "disconnected", updatedAt: new Date() }, $unset: { credentialsEncrypted: "", lastError: "" } });
}

export async function deleteAccount(accountId: string) {
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  await collection.deleteOne({ _id: accountId });
  // Prevent orphaned account-scoped data; messages remain in provider mailbox.
  const db = await (await import("./mongo")).getEmailDb();
  await Promise.all([
    db.collection("email_signatures").deleteMany({ accountId }),
    db.collection("email_drafts").deleteMany({ accountId }),
    db.collection("email_templates").deleteMany({ accountId }),
    db.collection("email_sync_state").deleteMany({ accountId }),
    db.collection("email_preferences").deleteMany({ accountId }),
  ]);
}

export async function getTitanPassword(account: EmailAccountDocument): Promise<string> {
  if (!account.credentialsEncrypted) {
    const envPassword = process.env.TITAN_PASSWORD;
    if (envPassword && account.emailAddress.toLowerCase() === TITAN_EMAIL) return envPassword;
    throw new Error("Titan account is not connected");
  }
  const parsed = JSON.parse(decryptSecret(account.credentialsEncrypted)) as { password?: string };
  if (!parsed.password) throw new Error("Titan account is not connected");
  return parsed.password;
}

export async function getGmailRefreshToken(account: EmailAccountDocument): Promise<string> {
  if (!account.credentialsEncrypted) throw new Error("Gmail account is not connected");
  const parsed = JSON.parse(decryptSecret(account.credentialsEncrypted)) as { refreshToken?: string };
  if (!parsed.refreshToken) throw new Error("Gmail account is not connected");
  return parsed.refreshToken;
}

export async function setGmailRefreshToken(accountId: string, refreshToken: string, emailAddress: string) {
  const account = await requireAccount(accountId);
  if (account.provider !== "gmail") throw new Error("Not a Gmail account");
  if (account.emailAddress !== emailAddress.toLowerCase()) throw new Error("Unexpected Gmail account");
  const collection = await emailCollection<EmailAccountDocument>("email_accounts");
  await collection.updateOne(
    { _id: accountId },
    { $set: { credentialsEncrypted: encryptSecret(JSON.stringify({ refreshToken })), status: "connected", lastError: undefined, updatedAt: new Date() } },
  );
}
