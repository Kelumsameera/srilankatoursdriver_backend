import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

interface EncryptedSecret {
  v: 1;
  keyId: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

function decodeKey(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return Buffer.from(trimmed, "hex");
  try {
    const base64 = Buffer.from(trimmed, "base64");
    if (base64.length === 32) return base64;
  } catch {
    // fall through to hashing
  }
  return createHash("sha256").update(trimmed, "utf8").digest();
}

function keyId(key: Buffer) {
  return createHash("sha256").update(key).digest("hex").slice(0, 16);
}

function currentKey(): { key: Buffer; id: string } {
  const raw = process.env.EMAIL_ENCRYPTION_KEY;
  if (!raw) throw new Error("EMAIL_ENCRYPTION_KEY is not configured");
  const key = decodeKey(raw);
  return { key, id: keyId(key) };
}

function previousKeys(): Map<string, Buffer> {
  const map = new Map<string, Buffer>();
  const previous = process.env.EMAIL_ENCRYPTION_KEY_PREVIOUS || "";
  for (const raw of previous.split(",")) {
    if (!raw.trim()) continue;
    const key = decodeKey(raw);
    map.set(keyId(key), key);
  }
  // Also support explicit rotation list. Current key is never required in this list.
  const json = process.env.EMAIL_ENCRYPTION_KEYS || "";
  if (json) {
    try {
      const parsed = JSON.parse(json) as Record<string, string>;
      for (const [id, value] of Object.entries(parsed)) {
        const key = decodeKey(value);
        map.set(id || keyId(key), key);
      }
    } catch {
      // Invalid optional rotation config must not crash unrelated reads; decrypt will fail safely.
    }
  }
  return map;
}

export function encryptSecret(plaintext: string): string {
  const { key, id } = currentKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload: EncryptedSecret = {
    v: 1,
    keyId: id,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

export function decryptSecret(encrypted: string): string {
  let payload: EncryptedSecret;
  try {
    payload = JSON.parse(Buffer.from(encrypted, "base64").toString("utf8")) as EncryptedSecret;
  } catch {
    throw new Error("Encrypted credential is malformed");
  }
  if (payload.v !== 1) throw new Error("Unsupported encrypted credential version");

  const current = currentKey();
  const keys = previousKeys();
  keys.set(current.id, current.key);

  const explicit = keys.get(payload.keyId);
  const candidates = explicit ? [explicit, current.key, ...keys.values()] : [current.key, ...keys.values()];
  let lastError: unknown;
  for (const key of candidates) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(payload.iv, "base64"));
      decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
      const plaintext = Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, "base64")), decipher.final()]);
      return plaintext.toString("utf8");
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error("Unable to decrypt credential; check EMAIL_ENCRYPTION_KEY rotation", { cause: lastError });
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}
