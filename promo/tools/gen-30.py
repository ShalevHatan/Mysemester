src = open("../tools/gen-long.py").read()
exec(src[:src.index('W = lambda')])
# Narration: one sentence per scene, as an <audio> in the scene's own file. scene: (seconds into the scene, file, its length).
VO = {"intro": (0.4, "v01", 3.83), "login": (0.2, "v02", 1.16), "connect": (0.3, "v03", 4.01), "home": (0.3, "v04", 1.37), "study": (0.3, "v05", 1.11),
      "assignments": (0.3, "v06", 1.71), "courses": (0.3, "v07", 2.48), "calendar": (0.3, "v08", 0.85), "notif": (0.4, "v09", 2.12), "end": (0.5, "v10", 1.6)}
def W(n, s):
    if n in VO:
        t, f, d = VO[n]
        s = s.replace("\n  </div>\n  <script>", f'\n    <audio id="{n}-vo" src="assets/voice/{f}.wav" data-start="{t}" data-duration="{d}" data-track-index="30" data-volume="1"></audio>\n  </div>\n  <script>', 1)
        assert f"{n}-vo" in s, n
    open(f"compositions/{n}.html", "w").write(s)
# Scene lengths follow the narration: each scene is its sentence plus a short breath, so the voice never waits for the picture.
INTRO = 4.5
L = {"login": 1.53, "connect": 4.6, "home": 2.13, "study": 2.33, "assignments": 2.43, "courses": 3.5, "calendar": 2.03, "notif": 3.0}
W("login", scene("login", "1 · נכנסים", [("login.mp4", 0, L["login"])], [("נכנסים עם <b>Google</b>", 0, L["login"])], [(0.1, 800, 500, 1.7, 0.5)]))
W("connect", scene("connect", "2 · מחברים פעם אחת", [("connect.mp4", 0, L["connect"])],
    [("מדביקים את הקישורים מ<b>המודל</b> ומ<b>תחנת המידע</b>", 0, 3.1), ("והכל <b>מתעדכן לבד</b>", 3.1, 1.5)],
    [(0.2, 900, 500, 1.6, 0.6), (3.75, 1150, 420, 1.4, 0.5)]))
W("home", scene("home", "3 · השבוע שלי", [("home.mp4", 0, L["home"])], [("רואים את <b>ההגשות הפתוחות</b>", 0, L["home"])], [(0.2, 900, 520, 1.45, 0.5)]))
W("study", scene("study", "4 · זמני לימוד", [("study.mp4", 0, L["study"])], [("קובעים לעצמכם <b>זמני לימוד</b>", 0, L["study"])], [(0.1, 800, 440, 1.4, 0.4), (1.1, 800, 450, 1, 0.01), (1.2, 330, 450, 1.6, 0.5)]))
W("assignments", scene("assignments", "5 · מטלות", [("assignments.mp4", 0, L["assignments"])],
    [("כל המטלות, <b>לפי מצב</b>", 0, L["assignments"])], [(0.2, 714, 380, 1.15, 0.5)]))
W("courses", scene("courses", "6 · קורסים", [("courses.mp4", 0, L["courses"])], [("כל קורס, עם <b>מעקב תרגולים</b>", 0, L["courses"])], [(0.2, 775, 450, 1.25, 0.5)]))
W("calendar", scene("calendar", "7 · יומן", [("calendar.mp4", 0, L["calendar"])], [("ויומן עם <b>הכל</b>", 0, L["calendar"])], [(0.2, 750, 420, 1.25, 0.5)]))
push_css = """.push { position: absolute; top: 96px; left: 350px; width: 580px; padding: 22px 26px; border-radius: 26px; background: rgba(250, 252, 253, 0.97); box-shadow: 0 24px 60px rgba(23, 49, 58, 0.28); display: flex; gap: 18px; align-items: center; }
    .push img { width: 72px; height: 72px; border-radius: 16px; }
    .push .pt { font-size: 28px; font-weight: 600; }
    .push .pb { font-size: 28px; font-weight: 500; color: #3b5560; margin-top: 4px; }
    .push .pa { position: absolute; top: 18px; left: 24px; font-size: 28px; color: #6b8088; font-weight: 500; }"""
push_html = """    <div class="push clip" id="notif-push" data-start="0.6" data-duration="2.4" data-track-index="20"><img src="assets/icon.png" alt="" /><div><div class="pt">הסמסטר שלי</div><div class="pb">יש פריט לימודים שדורש תשומת לב</div></div><div class="pa">עכשיו</div></div>"""
push_js = """      tl.fromTo("#notif-push", { y: -160, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: "back.out(1.4)" }, 0.6);"""
W("notif", scene("notif", "8 · התראות", [("push.mp4", 0, 3.0)], [("מתחילים לפגר? <b>מקבלים התראה</b>", 0, 3.0)], [(0.2, 1100, 600, 1.5, 0.5)], push_css, push_html, push_js))
W("intro", f"""<template>
  <style>
    {BASE}
    #intro-logo {{ position: absolute; left: 860px; top: 220px; width: 200px; height: 200px; border-radius: 44px; box-shadow: 0 24px 60px rgba(15,95,99,0.3); }}
    #intro-title {{ position: absolute; left: 0; right: 0; top: 470px; text-align: center; font-size: 120px; font-weight: 600; letter-spacing: -0.02em; }}
    #intro-sub {{ position: absolute; left: 0; right: 0; top: 650px; text-align: center; font-size: 56px; font-weight: 500; color: #0f5f63; }}
  </style>
  <div id="root" data-composition-id="intro" data-width="1920" data-height="1080">
    <div class="ground"></div>
    <img class="clip" id="intro-logo" src="assets/icon.png" alt="" data-start="0" data-duration="{INTRO}" data-track-index="1" />
    <h1 class="clip" id="intro-title" data-start="0" data-duration="{INTRO}" data-track-index="2"><span id="intro-title-i">הסמסטר שלי</span></h1>
    <div class="clip" id="intro-sub" data-start="1.7" data-duration="{INTRO - 1.7}" data-track-index="3"><span id="intro-sub-i">המודל ותחנת המידע, <b style="font-weight:600">במקום אחד</b></span></div>
  </div>
  <script>
    (() => {{
      const tl = gsap.timeline({{ paused: true }});
      tl.fromTo("#intro-logo", {{ scale: 0.85 }}, {{ scale: 1, duration: 0.5, ease: "back.out(1.6)" }}, 0);
      tl.fromTo("#intro-title-i", {{ y: 16 }}, {{ y: 0, duration: 0.4, ease: "power3.out" }}, 0);
      tl.fromTo("#intro-sub-i", {{ opacity: 0, y: 20 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }}, 1.7);  // with the second sentence of the narration
      window.__timelines["intro"] = tl;
    }})();
  </script>
</template>
""")
end_src = src[src.index('W("end"'):src.index('order = [')]
exec(end_src.replace('data-duration="4.5"', 'data-duration="2.5"').replace('data-duration="4.1"', 'data-duration="2.1"').replace('data-duration="3.6"', 'data-duration="2.2"').replace('data-start="0.9"', 'data-start="0.3"').replace('}}, 1.0);', '}}, 0.35);'))
order = [("intro", INTRO)] + [(k, v) for k, v in L.items()] + [("end", 2.5)]
exec(src[src.index('t = 0; scenes = []'):])
# Music bed under the whole film, quiet enough to sit under the narration (about -30 LUFS against a -16 LUFS voice).
idx = open("index.html").read()
mark = "\n    </div>\n    <script>"
assert idx.count(mark) == 1
open("index.html", "w").write(idx.replace(mark, f'\n      <audio id="music" src="assets/bgm/track.mp3" data-start="0" data-duration="{total}" data-track-index="2" data-volume="0.12" data-fade-in="0.4" data-fade-out="1.5"></audio>' + mark))
