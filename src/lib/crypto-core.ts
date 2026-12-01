import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM helpers shared by the app (src/lib/crypto.ts) and CLI scripts.

function keyFrom(raw: string | undefined) {
  const buf = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (buf.length !== 32) throw new Error("CREDENTIALS_KEY must be 32 bytes, base64-encoded");
  return buf;
}

export function encryptWith(rawKey: string | undefined, plain: string, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(rawKey), iv);
  cipher.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decryptWith(rawKey: string | undefined, payload: string, aad: string): string {
  const [v, iv, tag, ct] = payload.split(":");
  if (v !== "v1") throw new Error("Unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(rawKey), Buffer.from(iv, "base64"));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}
