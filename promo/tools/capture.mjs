// Captures the real app (local demo account) at 3x for the promo film.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const out = new URL('../assets/', import.meta.url).pathname;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 3, reducedMotion: 'reduce', locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
const page = await ctx.newPage();
const base = 'http://localhost:3100';
await page.goto(base + '/demo');
await page.getByRole('button', { name: 'כניסה לחשבון הדגמה' }).click();
await page.waitForURL(base + '/');
// The demo seeds dates relative to today. Captured on a Friday, two items fall into next week,
// so pull this demo user's quiz and homework 5 back to Saturday to show a full week.
const sql = `with u as (select id from auth.users order by created_at desc limit 1)
update public.assignments a set due_at = due_at - (case when title = 'בוחן 3' then interval '1 day' else interval '2 days' end)
from u where a.user_id = u.id and a.title in ('בוחן 3','תרגיל בית 5: גרפים')`;
console.log(execFileSync('docker', ['exec', 'supabase_db_Mysemester-test', 'psql', '-U', 'postgres', '-c', sql]).toString());
const clean = async () => { await page.waitForLoadState('networkidle'); await page.evaluate(() => document.querySelectorAll('nextjs-portal').forEach((e) => e.remove())); };
await page.reload();
await clean();
const rects = {};
const box = async (name, loc) => { const b = await loc.boundingBox(); rects[name] = b; };
const tasks = page.getByRole('region', { name: 'מה על הפרק' });
await box('home.tasks', tasks);
const items = tasks.locator('li');
const n = await items.count();
for (let i = 0; i < n; i++) { await box('home.item' + i, items.nth(i)); rects['home.item' + i].text = (await items.nth(i).innerText()).replace(/\s+/g, ' ').slice(0, 80); }
const heads = tasks.locator('h3');
for (let i = 0; i < await heads.count(); i++) { await box('home.h' + i, heads.nth(i)); rects['home.h' + i].text = await heads.nth(i).innerText(); }
const regions = page.getByRole('region');
for (let i = 0; i < await regions.count(); i++) { const b = await regions.nth(i).boundingBox(); if (b) rects['home.region' + i] = { ...b, name: await regions.nth(i).getAttribute('aria-label') ?? await regions.nth(i).getAttribute('aria-labelledby') }; }
await page.screenshot({ path: out + 'home.png' });
// The same page right after marking today's assignment done (the real result of the click).
const cb = items.nth(1).getByRole('checkbox');
await box('home.check1', cb);
await cb.click();
await page.waitForTimeout(1500);
await clean();
await page.screenshot({ path: out + 'home-done.png' });
const toast = page.getByRole('status').filter({ hasText: /./ });
for (let i = 0; i < await toast.count(); i++) { const b = await toast.nth(i).boundingBox(); if (b && b.width) rects['home.toast' + i] = { ...b, text: (await toast.nth(i).innerText()).slice(0, 60) }; }
await page.goto(base + '/courses');
await page.waitForLoadState('networkidle');
await page.getByRole('link', { name: /מערכות הפעלה/ }).first().click();
await page.waitForURL(/courses\/.+/);
await page.getByRole('heading', { level: 1, name: /מערכות הפעלה/ }).waitFor();
await page.getByText('ימים למבחן').first().waitFor();
await clean();
await box('course.stats', page.getByText('ימים למבחן').first().locator('xpath=ancestor::*[self::section or self::dl or self::div][2]'));
const cr = page.locator('main section, main [role=region], main dl');
for (let i = 0; i < await cr.count(); i++) { const b = await cr.nth(i).boundingBox(); if (b && b.width) rects['course.s' + i] = { ...b, text: (await cr.nth(i).innerText()).replace(/\s+/g, ' ').slice(0, 60) }; }
await box('course.h1', page.getByRole('heading', { level: 1, name: /מערכות הפעלה/ }));
await page.screenshot({ path: out + 'course.png' });
await page.goto(base + '/calendar');
await clean();
await page.screenshot({ path: out + 'calendar.png' });
const ev = page.locator('main a, main button, main [role=gridcell] *').filter({ hasText: /מבני נתונים|דף 2|בוחן 3|משמרת/ });
for (let i = 0; i < Math.min(await ev.count(), 12); i++) { const b = await ev.nth(i).boundingBox(); if (b) rects['cal.e' + i] = { ...b, text: (await ev.nth(i).innerText()).replace(/\s+/g, ' ').slice(0, 40) }; }
writeFileSync(out + 'rects.json', JSON.stringify(rects, null, 1));
await browser.close();
