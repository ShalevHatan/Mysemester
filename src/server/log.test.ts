import { afterEach, describe, expect, it, vi } from "vitest";
import { logEvent } from "./log";

function capture(fn: () => void): string {
  const spy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    fn();
    return spy.mock.calls.map((c) => String(c[0])).join("");
  } finally {
    spy.mockRestore();
  }
}

afterEach(() => vi.restoreAllMocks());

describe("logEvent", () => {
  it("writes one JSON line with allowed fields", () => {
    const out = capture(() => logEvent("sync.done", { sourceId: "s1", added: 3, durationMs: 12 }));
    expect(out.endsWith("\n")).toBe(true);
    expect(out.trim().split("\n")).toHaveLength(1);
    const o = JSON.parse(out);
    expect(o).toMatchObject({ event: "sync.done", sourceId: "s1", added: 3, durationMs: 12 });
  });

  it("drops keys not on the allowlist, never printing their values", () => {
    const out = capture(() =>
      logEvent("x", {
        url: "https://moodle27.braude.ac.il/?authtoken=SECRET",
        authtoken: "SECRET",
        body: "BEGIN:VCALENDAR",
        code: "ok",
      } as never),
    );
    expect(out).not.toContain("SECRET");
    expect(out).not.toContain("VCALENDAR");
    expect(out).not.toContain("moodle27");
    expect(JSON.parse(out).code).toBe("ok");
  });

  it("redacts URL-looking values even under allowed keys", () => {
    const out = capture(() => logEvent("x", { code: "see https://a.b/c?authtoken=SECRET" }));
    expect(out).not.toContain("SECRET");
    expect(JSON.parse(out).code).toBe("[redacted-url]");
  });

  it("redacts a URL-looking event name", () => {
    const out = capture(() => logEvent("https://a.b/?authtoken=SECRET", {}));
    expect(out).not.toContain("SECRET");
  });
});
