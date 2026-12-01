import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, loadTokenKey } from "./secret-box";

const key = randomBytes(32);
const AAD = "user-1:source-1";

describe("secret-box", () => {
  it("round-trips", () => {
    const s = encryptSecret("authtoken-123", key, 1, AAD);
    expect(s.keyVersion).toBe(1);
    expect(decryptSecret(s, key, AAD)).toBe("authtoken-123");
  });

  it("uses a fresh 12-byte IV each time", () => {
    const a = encryptSecret("same", key, 1, AAD);
    const b = encryptSecret("same", key, 1, AAD);
    expect(a.iv).not.toBe(b.iv);
    expect(Buffer.from(a.iv, "base64")).toHaveLength(12);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("throws when the ciphertext changed by one byte", () => {
    const s = encryptSecret("hello world", key, 1, AAD);
    const buf = Buffer.from(s.ciphertext, "base64");
    buf[0] ^= 1;
    expect(() =>
      decryptSecret({ ...s, ciphertext: buf.toString("base64") }, key, AAD),
    ).toThrow();
  });

  it("throws when the auth tag changed", () => {
    const s = encryptSecret("hello world", key, 1, AAD);
    const buf = Buffer.from(s.authTag, "base64");
    buf[0] ^= 1;
    expect(() =>
      decryptSecret({ ...s, authTag: buf.toString("base64") }, key, AAD),
    ).toThrow();
  });

  it("throws with a different key", () => {
    const s = encryptSecret("hello", key, 1, AAD);
    expect(() => decryptSecret(s, randomBytes(32), AAD)).toThrow();
  });

  it("throws with a different aad (ciphertext moved to another row)", () => {
    const s = encryptSecret("hello", key, 1, AAD);
    expect(() => decryptSecret(s, key, "user-1:source-2")).toThrow();
    expect(() => decryptSecret(s, key, "user-2:source-1")).toThrow();
    expect(() => decryptSecret(s, key, "")).toThrow();
  });

  it("rejects a key that is not 32 bytes", () => {
    expect(() => encryptSecret("x", randomBytes(16), 1, AAD)).toThrow();
  });
});

describe("loadTokenKey", () => {
  const original = process.env.ICAL_TOKEN_KEY;
  afterEach(() => {
    if (original === undefined) delete process.env.ICAL_TOKEN_KEY;
    else process.env.ICAL_TOKEN_KEY = original;
  });

  it("reads a 32-byte base64 key", () => {
    process.env.ICAL_TOKEN_KEY = randomBytes(32).toString("base64");
    expect(loadTokenKey()).toHaveLength(32);
  });

  it("throws when missing or the wrong length", () => {
    delete process.env.ICAL_TOKEN_KEY;
    expect(() => loadTokenKey()).toThrow();
    process.env.ICAL_TOKEN_KEY = randomBytes(16).toString("base64");
    expect(() => loadTokenKey()).toThrow();
  });
});
