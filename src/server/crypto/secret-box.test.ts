import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, loadTokenKey } from "./secret-box";

const key = randomBytes(32);

describe("secret-box", () => {
  it("round-trips", () => {
    const s = encryptSecret("authtoken-123", key, 1);
    expect(s.keyVersion).toBe(1);
    expect(decryptSecret(s, key)).toBe("authtoken-123");
  });

  it("uses a fresh 12-byte IV each time", () => {
    const a = encryptSecret("same", key, 1);
    const b = encryptSecret("same", key, 1);
    expect(a.iv).not.toBe(b.iv);
    expect(Buffer.from(a.iv, "base64")).toHaveLength(12);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("throws when the ciphertext changed by one byte", () => {
    const s = encryptSecret("hello world", key, 1);
    const buf = Buffer.from(s.ciphertext, "base64");
    buf[0] ^= 1;
    expect(() =>
      decryptSecret({ ...s, ciphertext: buf.toString("base64") }, key),
    ).toThrow();
  });

  it("throws when the auth tag changed", () => {
    const s = encryptSecret("hello world", key, 1);
    const buf = Buffer.from(s.authTag, "base64");
    buf[0] ^= 1;
    expect(() =>
      decryptSecret({ ...s, authTag: buf.toString("base64") }, key),
    ).toThrow();
  });

  it("throws with a different key", () => {
    const s = encryptSecret("hello", key, 1);
    expect(() => decryptSecret(s, randomBytes(32))).toThrow();
  });

  it("rejects a key that is not 32 bytes", () => {
    expect(() => encryptSecret("x", randomBytes(16), 1)).toThrow();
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
