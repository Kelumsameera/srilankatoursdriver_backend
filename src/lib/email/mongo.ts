import "server-only";
import { MongoClient, type Db, type Collection, type Document, type Filter, type OptionalUnlessRequiredId } from "mongodb";

const globalForMongo = globalThis as unknown as { __sltdEmailMongo?: Promise<MongoClient> };

function mongoUri() {
  return process.env.EMAIL_MONGODB_URI || process.env.MONGODB_URI || process.env.MONGO_URL || "";
}

function databaseName() {
  const configured = process.env.EMAIL_MONGODB_DB || process.env.MONGODB_DB || process.env.MONGO_DB || "";
  if (configured) return configured;
  try {
    const url = new URL(mongoUri());
    const path = url.pathname.replace(/^\//, "").split("?")[0];
    if (path) return decodeURIComponent(path);
  } catch {
    // fall through
  }
  return "srilankatoursdriver";
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = mongoUri();
  if (!uri) throw new Error("MONGODB_URI is not configured for the Email Management module");
  globalForMongo.__sltdEmailMongo ??= new MongoClient(uri, {
    appName: "sltd-email-module",
    maxPoolSize: 5,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 8_000,
    connectTimeoutMS: 8_000,
    socketTimeoutMS: 30_000,
  }).connect();
  return globalForMongo.__sltdEmailMongo;
}

export async function getEmailDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(databaseName());
}

export async function emailCollection<T extends Document>(name: string): Promise<Collection<T>> {
  const db = await getEmailDb();
  return db.collection<T>(name);
}

let indexesReady: Promise<void> | null = null;

export async function ensureEmailIndexes(): Promise<void> {
  indexesReady ??= (async () => {
    const db = await getEmailDb();
    const emailAccounts = db.collection("email_accounts");
    const templates = db.collection("email_templates");
    const signatures = db.collection("email_signatures");
    const drafts = db.collection("email_drafts");
    const audit = db.collection("email_audit_logs");
    const idempotency = db.collection("email_send_idempotency");
    const rateLimits = db.collection("email_rate_limits");
    const oauthStates = db.collection("email_oauth_states");
    const syncState = db.collection("email_sync_state");
    const preferences = db.collection("email_preferences");

    await Promise.all([
      emailAccounts.createIndex({ provider: 1, emailAddress: 1 }, { unique: true }),
      emailAccounts.createIndex({ emailAddress: 1 }),
      emailAccounts.createIndex({ status: 1 }),
      templates.createIndex({ accountId: 1, updatedAt: -1 }),
      templates.createIndex({ shared: 1, updatedAt: -1 }),
      signatures.createIndex({ accountId: 1 }, { unique: true }),
      drafts.createIndex({ accountId: 1, updatedAt: -1 }),
      drafts.createIndex({ accountId: 1, status: 1 }),
      audit.createIndex({ createdAt: -1 }),
      audit.createIndex({ accountId: 1, createdAt: -1 }),
      idempotency.createIndex({ key: 1 }, { unique: true }),
      idempotency.createIndex({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 }),
      rateLimits.createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 }),
      oauthStates.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      oauthStates.createIndex({ state: 1 }, { unique: true }),
      syncState.createIndex({ accountId: 1, folder: 1 }, { unique: true }),
      preferences.createIndex({ accountId: 1, adminUserId: 1 }, { unique: true }),
    ]);
  })().catch((error) => {
    indexesReady = null;
    throw error;
  });
  return indexesReady;
}

export function filter<T extends Document>(value: Filter<T>): Filter<T> {
  return value;
}

export function doc<T extends Document>(value: OptionalUnlessRequiredId<T>): OptionalUnlessRequiredId<T> {
  return value;
}
