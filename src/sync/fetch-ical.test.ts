import { describe, expect, it, vi } from "vitest";
import { fetchIcal } from "./fetch-ical";

const url = new URL(
  "https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=abc&preset_what=all&preset_time=custom",
);

/** A Response, in short. */
const res = (body: BodyInit | null, init: ResponseInit) => new Response(body, init);
const cal = { "content-type": "text/calendar; charset=utf-8" };

describe("fetchIcal", () => {
  it("returns the body on 200 text/calendar and uses redirect manual", async () => {
    const fetchImpl = vi.fn(async () => res("BEGIN:VCALENDAR", { status: 200, headers: cal }));
    const r = await fetchIcal(url, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(r).toEqual({ ok: true, body: "BEGIN:VCALENDAR" });
    const init = (fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit;
    expect(init.redirect).toBe("manual");
  });

  it("maps 3xx to auth_or_moved", async () => {
    for (const status of [301, 302, 303, 307]) {
      const r = await fetchIcal(url, {
        fetchImpl: (async () =>
          res(null, { status, headers: { location: "https://x/login" } })) as typeof fetch,
      });
      expect(r).toEqual({ ok: false, code: "auth_or_moved" });
    }
  });

  it("maps 404 to http_4xx and 503 to http_5xx", async () => {
    expect(
      await fetchIcal(url, { fetchImpl: (async () => res("", { status: 404 })) as typeof fetch }),
    ).toEqual({ ok: false, code: "http_4xx" });
    expect(
      await fetchIcal(url, { fetchImpl: (async () => res("", { status: 503 })) as typeof fetch }),
    ).toEqual({ ok: false, code: "http_5xx" });
  });

  it("rejects non-calendar content types", async () => {
    const r = await fetchIcal(url, {
      fetchImpl: (async () =>
        res("<html>", { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "bad_content_type" });
    const r2 = await fetchIcal(url, {
      fetchImpl: (async () => res("x", { status: 200 })) as typeof fetch,
    });
    expect(r2).toEqual({ ok: false, code: "bad_content_type" });
  });

  it("rejects a body over maxBytes, even with no Content-Length", async () => {
    const r = await fetchIcal(url, {
      fetchImpl: (async () =>
        res("a".repeat(1_000_001), { status: 200, headers: cal })) as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "too_large" });
  });

  it("accepts a body of exactly maxBytes", async () => {
    const r = await fetchIcal(url, {
      fetchImpl: (async () =>
        res("a".repeat(1_000_000), { status: 200, headers: cal })) as typeof fetch,
    });
    expect(r.ok).toBe(true);
  });

  it("stops reading a lying stream as soon as it passes the limit", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += 1;
        c.enqueue(new Uint8Array(400));
      },
    });
    const r = await fetchIcal(url, {
      maxBytes: 1000,
      fetchImpl: (async () =>
        res(stream, { status: 200, headers: { ...cal, "content-length": "10" } })) as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "too_large" });
    expect(pulled).toBeLessThan(10);
  });

  it("rejects by Content-Length before reading", async () => {
    const r = await fetchIcal(url, {
      maxBytes: 10,
      fetchImpl: (async () =>
        res("tiny", { status: 200, headers: { ...cal, "content-length": "999" } })) as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "too_large" });
  });

  it("returns timeout when aborted", async () => {
    const fetchImpl = ((_u: unknown, init: RequestInit) =>
      new Promise((_, reject) => {
        init.signal!.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      })) as unknown as typeof fetch;
    expect(await fetchIcal(url, { fetchImpl, timeoutMs: 20 })).toEqual({
      ok: false,
      code: "timeout",
    });
  });

  it("times out on a body that stalls", async () => {
    const stream = new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}) });
    const r = await fetchIcal(url, {
      timeoutMs: 30,
      fetchImpl: (async (_u: unknown, init: RequestInit) => {
        void init;
        return res(stream, { status: 200, headers: cal });
      }) as unknown as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "timeout" });
  });

  it("returns network on a network error", async () => {
    const r = await fetchIcal(url, {
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "network" });
  });

  it("re-validates and refuses a foreign URL without fetching", async () => {
    const fetchImpl = vi.fn();
    const r = await fetchIcal(new URL("https://evil.com/calendar/export_execute.php?userid=1&authtoken=a&preset_what=a&preset_time=b"), {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(r).toEqual({ ok: false, code: "ssrf_reject" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("honours allowedMediaTypes, and rejects the same response without it", async () => {
    const octet = () =>
      res("BEGIN:VCALENDAR", { status: 200, headers: { "content-type": "application/octet-stream" } });
    expect(
      await fetchIcal(url, {
        fetchImpl: octet as unknown as typeof fetch,
        allowedMediaTypes: ["application/octet-stream"],
      }),
    ).toEqual({ ok: true, body: "BEGIN:VCALENDAR" });
    expect(await fetchIcal(url, { fetchImpl: octet as unknown as typeof fetch })).toEqual({
      ok: false,
      code: "bad_content_type",
    });
  });

  it("fetches a Yedion link", async () => {
    const yUrl = new URL(
      "https://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=123&Google_Token=abc&Google_Population=S",
    );
    const fetchImpl = vi.fn(async () => res("BEGIN:VCALENDAR", { status: 200, headers: cal }));
    expect(await fetchIcal(yUrl, { fetchImpl: fetchImpl as unknown as typeof fetch })).toEqual({
      ok: true,
      body: "BEGIN:VCALENDAR",
    });
  });
});
