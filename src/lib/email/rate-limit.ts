import "server-only";
import { emailCollection, ensureEmailIndexes } from "./mongo";

interface RateLimitDoc {
  _id: string;
  count: number;
  resetAt: Date;
}

/** Durable fixed-window rate limiting; works across Vercel instances. */
export async function checkEmailRateLimit(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; retryAfterMs: number }> {
  await ensureEmailIndexes();
  const now = Date.now();
  const resetAt = new Date(now + windowMs);
  const collection = await emailCollection<RateLimitDoc>("email_rate_limits");
  const result = await collection.findOneAndUpdate(
    { _id: key, resetAt: { $gt: new Date(now) } },
    { $inc: { count: 1 }, $setOnInsert: { resetAt } },
    { upsert: true, returnDocument: "after", includeResultMetadata: false },
  );
  const doc = (result ?? { count: 1, resetAt }) as RateLimitDoc;
  if (doc.count > limit) return { allowed: false, retryAfterMs: Math.max(0, doc.resetAt.getTime() - now) };
  // If an expired window slipped through, reset it atomically.
  if (doc.resetAt.getTime() <= now) {
    await collection.updateOne({ _id: key }, { $set: { count: 1, resetAt } });
    return { allowed: true, retryAfterMs: 0 };
  }
  return { allowed: true, retryAfterMs: 0 };
}
