/** AES-256-GCM encryption for secrets stored in the database (provider access tokens). */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

export interface SecretCipher {
  encrypt(plaintext: string): string;
  decrypt(payload: string): string;
}

/**
 * Create a cipher from a base64 32-byte key.
 * Output format: `v1.<iv>.<auth tag>.<ciphertext>`, each part base64url. The version prefix allows key rotation later.
 */
export function createSecretCipher(base64Key: string): SecretCipher {
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) throw new Error("encryption key must be 32 bytes");

  return {
    encrypt(plaintext) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return [VERSION, iv, cipher.getAuthTag(), ciphertext]
        .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
        .join(".");
    },
    decrypt(payload) {
      const [version, iv, tag, ciphertext] = payload.split(".");
      if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error("unsupported encrypted payload");
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
    },
  };
}
