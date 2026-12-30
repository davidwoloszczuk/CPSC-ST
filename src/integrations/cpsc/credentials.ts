import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type CpscCredentials = { readonly jwt: string; readonly secret: string };
export type EncryptedCredentials = {
  readonly v: 1;
  readonly iv: string;
  readonly tag: string;
  readonly data: string;
};

function keyFrom(base64Key: string): Buffer {
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32)
    throw new Error("Credential key must be 32 bytes (base64-encoded) for AES-256-GCM.");
  return key;
}

export function encryptCredentials(
  credentials: CpscCredentials,
  base64Key: string,
): EncryptedCredentials {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(base64Key), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(credentials), "utf8"), cipher.final()]);
  return {
    v: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

export function decryptCredentials(
  sealed: EncryptedCredentials,
  base64Key: string,
): CpscCredentials {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFrom(base64Key),
    Buffer.from(sealed.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(sealed.tag, "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(sealed.data, "base64")),
    decipher.final(),
  ]).toString("utf8");
  const parsed: unknown = JSON.parse(plain);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as Record<string, unknown>).jwt !== "string" ||
    typeof (parsed as Record<string, unknown>).secret !== "string"
  ) {
    throw new Error("Decrypted credentials have an unexpected shape.");
  }
  const { jwt, secret } = parsed as CpscCredentials;
  return { jwt, secret };
}
