import "server-only";
import { emailCollection, ensureEmailIndexes } from "./mongo";
import type { SendEmailResult } from "./types";

interface SendIdempotencyDoc {
  _id: string;
  key: string;
  accountId: string;
  status: "started" | "sent" | "failed" | "ambiguous";
  result?: SendEmailResult;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export async function beginSendIdempotency(key: string, accountId: string): Promise<{ state: "new" | "duplicate"; result?: SendEmailResult }> {
  await ensureEmailIndexes();
  const collection = await emailCollection<SendIdempotencyDoc>("email_send_idempotency");
  const now = new Date();
  try {
    await collection.insertOne({ _id: key, key, accountId, status: "started", createdAt: now, updatedAt: now });
    return { state: "new" };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const existing = await collection.findOne({ _id: key, accountId });
      if (existing?.status === "sent" && existing.result) return { state: "duplicate", result: existing.result };
      if (existing?.status === "started" || existing?.status === "ambiguous" || existing?.status === "failed") {
        // Never automatically retry a send after an ambiguous provider failure.
        return { state: "duplicate", result: existing.result };
      }
      return { state: "duplicate", result: existing?.result };
    }
    throw error;
  }
}

export async function completeSendIdempotency(key: string, accountId: string, result: SendEmailResult) {
  const collection = await emailCollection<SendIdempotencyDoc>("email_send_idempotency");
  await collection.updateOne({ _id: key, accountId }, { $set: { status: "sent", result, updatedAt: new Date() } });
}

export async function failSendIdempotency(key: string, accountId: string, error: string, ambiguous = true) {
  const collection = await emailCollection<SendIdempotencyDoc>("email_send_idempotency");
  await collection.updateOne({ _id: key, accountId }, { $set: { status: ambiguous ? "ambiguous" : "failed", error, updatedAt: new Date() } });
}
