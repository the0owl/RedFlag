import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "crypto";

/**
 * AES-256-GCM encryption for secrets at rest (the admin AI API key).
 *
 * The key comes from ENCRYPTION_SECRET_KEY. A 64-char hex string or a
 * 32-byte base64 string is used directly; anything else is derived to 32
 * bytes via SHA-256 so any sufficiently strong secret works.
 */

export interface EncryptedPayload {
  ciphertext: string; // hex
  iv: string; // hex (12 bytes)
  authTag: string; // hex (16 bytes)
}

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

export function isEncryptionConfigured(): boolean {
  return Boolean(process.env.ENCRYPTION_SECRET_KEY);
}

function getKey(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET_KEY;
  if (!secret) {
    throw new Error("ENCRYPTION_SECRET_KEY is not set.");
  }
  if (/^[0-9a-fA-F]{64}$/.test(secret)) {
    return Buffer.from(secret, "hex");
  }
  const asBase64 = Buffer.from(secret, "base64");
  if (asBase64.length === 32) {
    return asBase64;
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSecret(plaintext: string): EncryptedPayload {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: encrypted.toString("hex"),
    iv: iv.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex"),
  };
}

export function decryptSecret(payload: EncryptedPayload): string {
  const decipher = createDecipheriv(
    ALGORITHM,
    getKey(),
    Buffer.from(payload.iv, "hex"),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
