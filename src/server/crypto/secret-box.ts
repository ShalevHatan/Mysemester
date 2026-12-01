import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type SealedSecret = {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

function assertKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) throw new Error('secret-box: key must be 32 bytes');
}

/** AES-256-GCM with a fresh random 96-bit IV per call. */
export function encryptSecret(plain: string, key: Buffer, keyVersion: number): SealedSecret {
  assertKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion,
  };
}

/** Throws if the data was modified or the key is wrong. */
export function decryptSecret(s: SealedSecret, key: Buffer): string {
  assertKey(key);
  const iv = Buffer.from(s.iv, 'base64');
  const tag = Buffer.from(s.authTag, 'base64');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error('secret-box: malformed sealed secret');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(Buffer.from(s.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

/** Reads ICAL_TOKEN_KEY (base64) and checks it is exactly 32 bytes. Never echoes the value. */
export function loadTokenKey(): Buffer {
  const raw = process.env.ICAL_TOKEN_KEY;
  if (!raw) throw new Error('ICAL_TOKEN_KEY is not set');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== KEY_BYTES) throw new Error('ICAL_TOKEN_KEY must be 32 bytes in base64');
  return key;
}
