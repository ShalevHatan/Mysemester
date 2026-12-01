import { describe, expect, it } from "vitest";
import { validateMoodleUrl, validateSourceUrl, validateYedionUrl } from "./source-url";

const good =
  "https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=abc&preset_what=all&preset_time=custom";

describe("validateMoodleUrl", () => {
  it("accepts a valid URL, with surrounding whitespace", () => {
    const r = validateMoodleUrl(`  ${good}\n`);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.host).toBe("moodle27.braude.ac.il");
  });

  it("accepts an uppercase host and an explicit :443", () => {
    expect(
      validateMoodleUrl(good.replace("moodle27.braude", "MOODLE27.Braude")).ok,
    ).toBe(true);
    expect(validateMoodleUrl(good.replace(".il/", ".il:443/")).ok).toBe(true);
  });

  it("rejects garbage as invalid", () => {
    expect(validateMoodleUrl("not a url")).toEqual({ ok: false, reason: "invalid" });
    expect(validateMoodleUrl("")).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects http", () => {
    expect(validateMoodleUrl(good.replace("https", "http"))).toEqual({
      ok: false,
      reason: "not_https",
    });
  });

  it("rejects userinfo tricks", () => {
    const evil = good.replace(
      "https://moodle27.braude.ac.il",
      "https://moodle27.braude.ac.il@evil.com",
    );
    expect(validateMoodleUrl(evil).ok).toBe(false);
    const evil2 = good.replace("https://", "https://user:pw@");
    expect(validateMoodleUrl(evil2).ok).toBe(false);
  });

  it("rejects other hosts and look-alikes", () => {
    for (const h of [
      "evil.com",
      "moodle27.braude.ac.il.evil.com",
      "sub.moodle27.braude.ac.il",
      "127.0.0.1",
    ]) {
      expect(
        validateMoodleUrl(good.replace("moodle27.braude.ac.il", h)),
      ).toEqual({ ok: false, reason: "host_not_allowed" });
    }
  });

  it("rejects a non-default port", () => {
    expect(validateMoodleUrl(good.replace(".il/", ".il:8443/")).ok).toBe(false);
  });

  it("rejects another path", () => {
    expect(
      validateMoodleUrl(good.replace("export_execute.php", "other.php")),
    ).toEqual({ ok: false, reason: "path_not_allowed" });
  });

  it("rejects a missing authtoken or empty param", () => {
    expect(validateMoodleUrl(good.replace("&authtoken=abc", ""))).toEqual({
      ok: false,
      reason: "missing_params",
    });
    expect(validateMoodleUrl(good.replace("authtoken=abc", "authtoken="))).toEqual({
      ok: false,
      reason: "missing_params",
    });
  });

  it("returns a canonical URL with exactly the four params", () => {
    const r = validateMoodleUrl(
      good.replace("moodle27.braude.ac.il", "MOODLE27.braude.ac.il:443") + "&lang=he&course=5",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url.href).toBe(
      "https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=abc&preset_what=all&preset_time=custom",
    );
    expect([...r.url.searchParams.keys()]).toEqual([
      "userid",
      "authtoken",
      "preset_what",
      "preset_time",
    ]);
  });

  it("drops a fragment", () => {
    const r = validateMoodleUrl(`${good}#frag`);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.url.hash).toBe("");
      expect(r.url.href).not.toContain("#");
    }
  });

  it("rejects a duplicated required param as invalid", () => {
    expect(validateMoodleUrl(`${good}&authtoken=other`)).toEqual({ ok: false, reason: "invalid" });
    expect(validateMoodleUrl(`${good}&userid=2`)).toEqual({ ok: false, reason: "invalid" });
  });
});

const yGood =
  "https://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=123&Google_Token=abc&Google_Population=S";

describe("validateYedionUrl", () => {
  it("accepts a valid link and rebuilds it canonically", () => {
    const r = validateYedionUrl(`  ${yGood}&x=1#f\n`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.host).toBe("info.braude.ac.il");
    expect(r.url.href).toBe(yGood);
    expect([...r.url.searchParams.keys()]).toEqual(["prgname", "Google_InnerID", "Google_Token", "Google_Population"]);
    expect(r.url.hash).toBe("");
  });

  it.each([
    ["http", yGood.replace("https", "http"), "not_https"],
    ["userinfo", yGood.replace("info.braude.ac.il", "info.braude.ac.il@evil.com"), "invalid"],
    ["port", yGood.replace(".il/", ".il:8443/"), "invalid"],
    ["other prgname", yGood.replace("PublicHours", "Other"), "path_not_allowed"],
    ["missing prgname", yGood.replace("prgname=PublicHours&", ""), "path_not_allowed"],
    ["non-numeric id", yGood.replace("=123", "=12a"), "missing_params"],
    ["empty token", yGood.replace("Google_Token=abc", "Google_Token="), "missing_params"],
    ["duplicate token", `${yGood}&Google_Token=def`, "invalid"],
    // The real link carries Google_Population=S; without it the Yedion answers "קוד שגוי".
    ["missing population", yGood.replace("&Google_Population=S", ""), "missing_params"],
    ["empty population", yGood.replace("Google_Population=S", "Google_Population="), "missing_params"],
    ["non-letter population", yGood.replace("Google_Population=S", "Google_Population=1"), "missing_params"],
    ["duplicate population", `${yGood}&Google_Population=S`, "invalid"],
    ["other host", yGood.replace("info.braude.ac.il", "evil.com"), "host_not_allowed"],
    ["bad path", yGood.replace("fireflyweb.aspx", "x.aspx"), "path_not_allowed"],
    ["garbage", "nope", "invalid"],
  ])("rejects %s", (_n, raw, reason) => {
    expect(validateYedionUrl(raw)).toEqual({ ok: false, reason });
  });
});

describe("validateSourceUrl", () => {
  it("dispatches by kind", () => {
    expect(validateSourceUrl("yedion", yGood).ok).toBe(true);
    expect(validateSourceUrl("moodle", good).ok).toBe(true);
  });
  it("does not mix kinds", () => {
    expect(validateSourceUrl("yedion", good)).toEqual({ ok: false, reason: "host_not_allowed" });
    expect(validateSourceUrl("moodle", yGood)).toEqual({ ok: false, reason: "host_not_allowed" });
  });
});
