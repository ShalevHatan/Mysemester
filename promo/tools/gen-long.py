FONT = """@font-face { font-family: "PlexHe"; font-weight: 500; src: url(assets/fonts/plex-he-500.woff2) format("woff2"); }
    @font-face { font-family: "PlexHe"; font-weight: 600; src: url(assets/fonts/plex-he-600.woff2) format("woff2"); }"""
BASE = FONT + """
    #root { position: absolute; inset: 0; overflow: hidden; font-family: "PlexHe", "Inter", sans-serif; color: #17313a; direction: rtl; }
    .ground { position: absolute; inset: 0; background:
        radial-gradient(832px 672px at 0% 0%, #bfe8da 0%, transparent 72%),
        radial-gradient(864px 736px at 100% 100%, #cbe1f6 0%, transparent 72%),
        radial-gradient(672px 608px at 100% 0%, #dedaf9 0%, transparent 68%),
        linear-gradient(135deg, #d3eee4 0%, #d8e8f8 50%, #e4e1fa 100%); }
    .frame { position: absolute; left: 320px; top: 70px; width: 1280px; height: 720px; border-radius: 22px; overflow: hidden; box-shadow: 0 30px 80px rgba(23, 49, 58, 0.22); background: #e8f0f6; }
    .zoom { position: absolute; left: 0; top: 0; width: 1280px; height: 720px; transform-origin: 0 0; }
    .zoom video { position: absolute; left: 0; top: 0; width: 1280px; height: 720px; object-fit: cover; }
    .cap { position: absolute; left: 120px; right: 120px; top: 840px; text-align: center; font-size: 64px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; }
    .cap b { color: #0f5f63; font-weight: 600; }
    .step { position: absolute; top: 24px; right: 320px; font-size: 30px; font-weight: 600; color: #0f5f63; }"""

def zoom_js(cid, zooms):
    out = []
    for t, px, py, s, d in zooms:
        fx, fy = px * 0.8, py * 0.8
        x = min(0, max(1280 - 1280 * s, 640 - fx * s)); y = min(0, max(720 - 720 * s, 360 - fy * s))
        out.append(f'      tl.to("#{cid}-z", {{ scale: {s}, x: {x:.1f}, y: {y:.1f}, duration: {d}, ease: "power2.inOut" }}, {t});')
    return "\n".join(out)

def scene(cid, step, clips, caps, zooms=(), extra_css="", extra_html="", extra_js=""):
    vids = "\n".join(f'          <video class="clip" id="{cid}-v{i}" src="assets/clips/{src}" data-start="{s}" data-duration="{d}" data-track-index="{i+1}" muted playsinline></video>' for i,(src,s,d) in enumerate(clips))
    capshtml = "\n".join(f'    <div class="cap clip" id="{cid}-c{i}" data-start="{s}" data-duration="{d}" data-track-index="{10+i}"><span id="{cid}-c{i}-i">{t}</span></div>' for i,(t,s,d) in enumerate(caps))
    capjs = "\n".join(f'      tl.fromTo("#{cid}-c{i}-i", {{ opacity: 0, y: 24 }}, {{ opacity: 1, y: 0, duration: 0.35, ease: "power3.out" }}, {s + 0.05});' for i,(t,s,d) in enumerate(caps))
    return f"""<template>
  <style>
    {BASE}
    {extra_css}
  </style>
  <div id="root" data-composition-id="{cid}" data-width="1920" data-height="1080">
    <div class="ground"></div>
    <div class="step" id="{cid}-step">{step}</div>
    <div class="frame" id="{cid}-frame">
      <div class="zoom" id="{cid}-z">
{vids}
      </div>
    </div>
{capshtml}
{extra_html}
  </div>
  <script>
    (() => {{
      const tl = gsap.timeline({{ paused: true }});
      tl.fromTo("#{cid}-frame", {{ opacity: 0, scale: 0.97 }}, {{ opacity: 1, scale: 1, duration: 0.4, ease: "power3.out" }}, 0);
      tl.fromTo("#{cid}-step", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.3 }}, 0.1);
      tl.set("#{cid}-z", {{ scale: 1, x: 0, y: 0 }}, 0);
{zoom_js(cid, zooms)}
{capjs}
{extra_js}
      window.__timelines["{cid}"] = tl;
    }})();
  </script>
</template>
"""
W = lambda n, s: open(f"compositions/{n}.html", "w").write(s)

W("login", scene("login", "1 · נכנסים", [("login.mp4", 0, 2.9)],
    [("נכנסים עם <b>חשבון Google</b>", 0, 2.9)],
    [(0.3, 800, 500, 1.3, 0.7)]))
W("connect", scene("connect", "2 · מחברים פעם אחת", [("connect.mp4", 0, 9.5)],
    [("מדביקים את קישור <b>ייצוא לוח השנה</b> מהמודל", 0, 3.2), ("ואת קישור <b>ייצוא היומן</b> מתחנת המידע", 3.2, 3.0), ("וזהו. מעכשיו הכל <b>מתעדכן לבד</b>", 6.2, 3.3)],
    [(0.4, 1040, 480, 1.3, 0.8), (6.0, 800, 450, 1, 0.6)]))
W("home", scene("home", "3 · השבוע שלי", [("home.mp4", 0, 6)],
    [("מה על הפרק: <b>ההגשות הפתוחות</b> שלך", 0, 3.0), ("באיחור, להיום ולהשבוע. ומסמנים מה <b>שסיימתם</b>", 3.0, 3.0)],
    [(0.4, 900, 520, 1.15, 0.8)]))
W("study", scene("study", "4 · זמני לימוד", [("study.mp4", 0, 7.5)],
    [("קובעים לעצמכם <b>זמני לימוד</b>", 0, 3.6), ("והם מופיעים ב<b>תכנון השבוע</b>", 3.6, 3.9)],
    [(1.2, 800, 440, 1.2, 0.6), (3.2, 330, 450, 1.5, 0.8)]))
W("assignments", scene("assignments", "5 · מטלות", [("assignments.mp4", 0, 4.4)],
    [("כל המטלות במקום אחד, <b>לפי מצב</b>", 0, 4.4)],
    [(0.3, 680, 400, 1.15, 0.8)]))
W("courses", scene("courses", "6 · קורסים", [("courses.mp4", 0, 8.8)],
    [("כל הקורסים: <b>מצב והגשה הבאה</b> בכל קורס", 0, 3.6), ("נכנסים לכל קורס מ<b>דף הקורסים</b>", 3.6, 1.9), ("ובתוכו: מטלות, הערות ו<b>מעקב תרגולים</b>", 5.5, 3.3)],
    [(0.2, 930, 560, 1.12, 0.6), (3.5, 800, 450, 1, 0.01)]))
W("calendar", scene("calendar", "7 · יומן", [("calendar.mp4", 0, 4.2)],
    [("ביומן: <b>שיעורים, הגשות וזמני לימוד</b>", 0, 4.2)],
    []))

push_css = """.push { position: absolute; top: 96px; left: 350px; width: 580px; padding: 22px 26px; border-radius: 26px; background: rgba(250, 252, 253, 0.97); box-shadow: 0 24px 60px rgba(23, 49, 58, 0.28); display: flex; gap: 18px; align-items: center; }
    .push img { width: 72px; height: 72px; border-radius: 16px; }
    .push .pt { font-size: 28px; font-weight: 600; }
    .push .pb { font-size: 28px; font-weight: 500; color: #3b5560; margin-top: 4px; }
    .push .pa { position: absolute; top: 18px; left: 24px; font-size: 28px; color: #6b8088; font-weight: 500; }"""
push_html = """    <div class="push clip" id="notif-push" data-start="1.0" data-duration="2.6" data-track-index="20"><img src="assets/icon.png" alt="" /><div><div class="pt">הסמסטר שלי</div><div class="pb">יש פריט לימודים שדורש תשומת לב</div></div><div class="pa">עכשיו</div></div>"""
push_js = """      tl.fromTo("#notif-push", { y: -160, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: "back.out(1.4)" }, 1.0);
      tl.to("#notif-push", { y: -160, opacity: 0, duration: 0.35, ease: "power2.in" }, 3.2);"""
W("notif", scene("notif", "8 · התראות", [("push.mp4", 0, 2.8), ("bell.mp4", 2.8, 3.7)],
    [("מתחילים לפגר? <b>מקבלים התראה</b>", 0, 2.8), ("וגם <b>תזכורות</b> בתוך האפליקציה", 2.8, 3.7)],
    [(0.3, 1100, 600, 1.3, 0.7), (2.75, 800, 450, 1, 0.01), (3.1, 250, 260, 1.5, 0.7)],
    push_css, push_html, push_js))

W("intro", f"""<template>
  <style>
    {BASE}
    .src {{ position: absolute; top: 400px; width: 600px; height: 250px; border-radius: 36px; background: rgba(255,255,255,0.78); box-shadow: 0 18px 50px rgba(23,49,58,0.13); text-align: center; padding-top: 52px; }}
    .src .n {{ font-size: 76px; font-weight: 600; color: #17313a; line-height: 1.1; }}
    .src .w {{ font-size: 42px; font-weight: 500; color: #0f5f63; margin-top: 14px; }}
    #intro-k0 {{ right: 260px; }} #intro-k1 {{ left: 260px; }}
    #intro-logo {{ position: absolute; left: 860px; top: 200px; width: 200px; height: 200px; border-radius: 44px; box-shadow: 0 24px 60px rgba(15,95,99,0.3); }}
    #intro-title {{ position: absolute; left: 0; right: 0; top: 450px; text-align: center; font-size: 120px; font-weight: 600; letter-spacing: -0.02em; }}
    #intro-sub {{ position: absolute; left: 0; right: 0; top: 620px; text-align: center; font-size: 54px; font-weight: 500; color: #0f5f63; line-height: 1.35; }}
  </style>
  <div id="root" data-composition-id="intro" data-width="1920" data-height="1080">
    <div class="ground"></div>
    <div class="src clip" id="intro-k0" data-start="0" data-duration="1.7" data-track-index="1"><div class="n">המודל</div><div class="w">מטלות ובחנים</div></div>
    <div class="src clip" id="intro-k1" data-start="0" data-duration="1.7" data-track-index="2"><div class="n">תחנת המידע</div><div class="w">שיעורים ומבחנים</div></div>
    <img class="clip" id="intro-logo" src="assets/icon.png" alt="" data-start="1.4" data-duration="3.1" data-track-index="3" />
    <h1 class="clip" id="intro-title" data-start="1.5" data-duration="3.0" data-track-index="4"><span id="intro-title-i">הסמסטר שלי</span></h1>
    <div class="clip" id="intro-sub" data-start="1.6" data-duration="2.9" data-track-index="5"><span id="intro-sub-i">הכל במקום אחד, <b style="font-weight:600">שמתעדכן לבד</b>.<br />ומקום לעקוב אחרי התרגול שלכם.</span></div>
  </div>
  <script>
    (() => {{
      const tl = gsap.timeline({{ paused: true }});
      ["#intro-k0", "#intro-k1"].forEach((k) => tl.fromTo(k, {{ y: 0 }}, {{ y: -12, duration: 0.7, ease: "sine.inOut" }}, 0));
      tl.to("#intro-k0", {{ x: -400, scale: 0.4, opacity: 0, duration: 0.45, ease: "power3.in" }}, 1.2);
      tl.to("#intro-k1", {{ x: 400, scale: 0.4, opacity: 0, duration: 0.45, ease: "power3.in" }}, 1.2);
      tl.fromTo("#intro-logo", {{ scale: 0.3, opacity: 0 }}, {{ scale: 1, opacity: 1, duration: 0.5, ease: "back.out(1.6)" }}, 1.4);
      tl.fromTo("#intro-title-i", {{ opacity: 0, y: 30 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }}, 1.52);
      tl.fromTo("#intro-sub-i", {{ opacity: 0, y: 20 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }}, 1.62);
      window.__timelines["intro"] = tl;
    }})();
  </script>
</template>
""")

W("end", f"""<template>
  <style>
    {FONT}
    #root {{ position: absolute; inset: 0; overflow: hidden; font-family: "PlexHe", "Inter", sans-serif; background: #0f5f63; color: #fff; direction: rtl; }}
    #end-logo {{ position: absolute; left: 885px; top: 170px; width: 150px; height: 150px; border-radius: 34px; }}
    #end-name {{ position: absolute; left: 0; right: 0; top: 360px; text-align: center; font-size: 110px; font-weight: 600; color: #bfe8da; }}
    #end-join {{ position: absolute; left: 0; right: 0; top: 520px; text-align: center; font-size: 96px; font-weight: 600; }}
    #end-url {{ position: absolute; left: 0; right: 0; top: 760px; text-align: center; font-size: 52px; font-weight: 600; color: #e1efef; font-family: "Inter", sans-serif; direction: ltr; }}
  </style>
  <div id="root" data-composition-id="end" data-width="1920" data-height="1080">
    <img class="clip" id="end-logo" src="assets/icon.png" alt="" data-start="0" data-duration="4.5" data-track-index="1" />
    <h2 class="clip" id="end-name" data-start="0" data-duration="4.5" data-track-index="2"><span id="end-name-i">הסמסטר שלי</span></h2>
    <h1 class="clip" id="end-join" data-start="0.4" data-duration="4.1" data-track-index="3"><span id="end-join-i">נסו עכשיו, בלי הרשמה</span></h1>
    <div class="clip" id="end-url" data-start="0.9" data-duration="3.6" data-track-index="4"><span id="end-url-i">mysemester-iota.vercel.app/demo</span></div>
  </div>
  <script>
    (() => {{
      const tl = gsap.timeline({{ paused: true }});
      tl.fromTo("#end-logo", {{ opacity: 0, scale: 0.6 }}, {{ opacity: 1, scale: 1, duration: 0.45, ease: "back.out(1.6)" }}, 0.05);
      tl.fromTo("#end-name-i", {{ opacity: 0, y: 30 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }}, 0.15);
      tl.fromTo("#end-join-i", {{ opacity: 0, y: 40 }}, {{ opacity: 1, y: 0, duration: 0.45, ease: "power4.out" }}, 0.45);
      tl.fromTo("#end-url-i", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.3 }}, 1.0);
      window.__timelines["end"] = tl;
    }})();
  </script>
</template>
""")

order = [("intro",4.5),("login",2.9),("connect",9.5),("home",6),("study",7.5),("assignments",4.4),("courses",8.8),("calendar",4.2),("notif",6.5),("end",4.5)]
t = 0; scenes = []
for c, d in order: scenes.append((c, round(t, 2), d)); t += d
total = round(t, 2)
hosts = "\n".join(f'      <div id="s-{c}" class="clip" data-composition-id="{c}" data-composition-src="compositions/{c}.html" data-start="{s}" data-duration="{d}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>' for c,s,d in scenes)
open("index.html","w").write(f"""<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: #d8e8f8; }}
      #root {{ position: relative; width: 1920px; height: 1080px; overflow: hidden; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{total}" data-width="1920" data-height="1080">
{hosts}
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
""")
print(scenes, total)
