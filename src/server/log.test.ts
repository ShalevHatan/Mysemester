import { afterEach, describe, expect, it, vi } from "vitest";
import { logEvent } from "./log";

/** What `fn` wrote to stdout. */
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

  it("redacts a webcal:// URL", () => {
    const out = capture(() =>
      logEvent("x", { code: "webcal://moodle27.braude.ac.il/calendar/export_execute.php?x=SECRET" }),
    );
    expect(out).not.toContain("SECRET");
    expect(JSON.parse(out).code).toBe("[redacted-url]");
  });

  it("redacts a scheme-less Moodle export URL", () => {
    const out = capture(() =>
      logEvent("x", { code: "moodle27.braude.ac.il/calendar/export_execute.php?userid=SECRET" }),
    );
    expect(out).not.toContain("SECRET");
    expect(JSON.parse(out).code).toBe("[redacted-url]");
  });

  it("redacts a scheme-less Yedion link and its bare token fragment", () => {
    const link = capture(() =>
      logEvent("x", { code: "info.braude.ac.il/yedion/fireflyweb.aspx?prgname=x&Google_InnerID=SECRET&Google_Token=SECRET" }),
    );
    expect(link).not.toContain("SECRET");
    const bare = capture(() => logEvent("x", { status: "google_token=SECRET" }));
    expect(bare).not.toContain("SECRET");
  });

  it("redacts a bare authtoken= fragment", () => {
    const out = capture(() => logEvent("x", { status: "AuthToken=SECRET&userid=1" }));
    expect(out).not.toContain("SECRET");
    expect(JSON.parse(out).status).toBe("[redacted-url]");
  });

  it("keeps the cron tally keys success and errors", () => {
    const out = capture(() => logEvent("cron.sync", { status: "success", success: 3, errors: 1, skipped: 2 }));
    expect(JSON.parse(out)).toMatchObject({ success: 3, errors: 1, skipped: 2 });
  });

  it("leaves plain codes alone", () => {
    const out = capture(() => logEvent("sync.done", { code: "auth_or_moved", status: "error" }));
    expect(JSON.parse(out)).toMatchObject({ code: "auth_or_moved", status: "error" });
  });

  it("keeps the counts of a Yedion sync", () => {
    const counts = { seen: 9, sessions: 5, exams: 2, markers: 1, terms: 1, coursesCreated: 3, coursesMatched: 2, examsMissingFlagged: 1, sessionsDeleted: 4 };
    const out = capture(() => logEvent("sync.run", { status: "success", ...counts }));
    expect(JSON.parse(out)).toMatchObject(counts);
  });
});
