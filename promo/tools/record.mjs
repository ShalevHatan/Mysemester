// Records the real app (local test stack) as short clips for the 30-second film.
// Needs: the test stack running and a dev server on the test env at BASE (default http://localhost:3200).
// Writes promo/short/assets/clips/<scene>.webm and marks.json (seconds into each clip).
import { chromium } from 'playwright';
import { createJiti } from 'jiti';
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = fileURLToPath(new URL('../short/assets/clips/', import.meta.url));
mkdirSync(out, { recursive: true });
const base = process.env.BASE ?? 'http://localhost:3200';
const jiti = createJiti(import.meta.url, { alias: { '@': root + 'src' } });
const { applyTestEnv } = await import(root + 'tests/test-env.mjs');
applyTestEnv();
const { createTestUser, deleteTestUser } = await jiti.import(root + 'tests/integration/helpers/users.ts');
const { seedMoodleSource, seedYedionSource, SEED_URL, YEDION_SEED_URL } = await jiti.import(root + 'tests/integration/helpers/sources.ts');

const W = 1600, H = 900;
const ctxOpts = { viewport: { width: W, height: H }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', reducedMotion: 'no-preference' };
// A visible cursor (headless video has none) and no Next dev overlay.
const cursorInit = () => {
  addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style');
    s.textContent = `nextjs-portal{display:none!important}
/* the throwaway test account's email at the foot of the sidebar */ aside bdi.truncate{visibility:hidden}
#vc{position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px)}
#vc i{position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;background:rgba(15,94,99,.25);transform:scale(0);transition:transform .25s}
#vc.down i{transform:scale(1.6)}`;
    document.head.append(s);
    const c = document.createElement('div');
    c.id = 'vc';
    c.innerHTML = '<i></i><svg width="28" height="28" viewBox="0 0 24 24"><path d="M5 3l14 8-6.5 1.5L9 19z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.body.append(c);
    const at = (x, y) => (c.style.transform = `translate(${x - 5}px,${y - 3}px)`);
    if (window.__vc) at(...window.__vc);
    addEventListener('mousemove', (e) => { window.__vc = [e.clientX, e.clientY]; at(e.clientX, e.clientY); }, true);
    addEventListener('mousedown', () => c.classList.add('down'), true);
    addEventListener('mouseup', () => c.classList.remove('down'), true);
  });
};
const settle = async (page) => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); };
const center = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const glide = async (page, loc, steps = 30) => { const [x, y] = await center(loc); await page.mouse.move(x, y, { steps }); };
// Press without releasing a click: shows the press on screen, sends nothing.
const pressOnly = async (page) => { await page.evaluate(() => document.getElementById('vc')?.classList.add('down')); await page.waitForTimeout(300); await page.evaluate(() => document.getElementById('vc')?.classList.remove('down')); };

const browser = await chromium.launch();
const marks = {};

// One fresh email account for the whole film: it connects both sources, so every scene shows the same courses.
async function userState(user) {
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  await p.goto(base + '/login/password');
  await p.getByLabel('מייל').fill(user.email);
  await p.getByLabel('סיסמה').fill(user.password);
  await p.getByRole('button', { name: 'כניסה', exact: true }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 });
  const s = await ctx.storageState();
  await ctx.close();
  return s;
}

const only = process.env.SCENES?.split(',');
async function scene(name, storageState, run, init) {
  if (only && !only.includes(name)) return;
  const ctx = await browser.newContext({ ...ctxOpts, storageState, recordVideo: { dir: out, size: { width: W, height: H } } });
  await ctx.addInitScript(cursorInit);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const t0 = Date.now();
  const m = {};
  const mark = (k) => (m[k] = (Date.now() - t0) / 1000);
  await page.mouse.move(W * 0.55, H * 0.6);
  try { await run(page, mark); } catch (e) { await page.screenshot({ path: out + name + '-error.png' }); throw e; }
  await page.waitForTimeout(600);
  const path = await page.video().path();
  await ctx.close();
  renameSync(path, out + name + '.webm');
  marks[name] = m;
  console.log(name, m);
}

const user = await createTestUser('video');
// The account is thrown away at the end, even when a scene fails: left behind, its sources are due
// for sync and break tests/integration/cron-sync.test.ts on the same test stack.
try {
const real = await userState(user);

await scene('login', undefined, async (page, mark) => {
  await page.goto(base + '/login');
  await settle(page);
  mark('start');
  await page.waitForTimeout(600);
  await glide(page, page.getByRole('button', { name: /כניסה עם Google/ }), 30);
  await pressOnly(page);
  await page.waitForTimeout(800);
});

await scene('connect', real, async (page, mark) => {
  // The first sign-in guide, as a new student sees it. The links are fake; nothing is sent.
  await page.goto(base + '/welcome');
  await settle(page);
  mark('start');
  const moodle = page.getByLabel('קישור לוח השנה מהמודל');
  await page.waitForTimeout(700);
  await glide(page, moodle, 25);
  await moodle.click();
  await moodle.pressSequentially(SEED_URL, { delay: 4 });
  await glide(page, page.getByRole('button', { name: 'חבר והמשך' }), 15);
  await pressOnly(page);
  mark('moodleTyped');
  // What a real sync of the Moodle link produces, loaded from the sanitized fixture.
  await seedMoodleSource(user.id);
  await page.reload();
  await settle(page);
  mark('step2');
  const yedion = page.getByLabel('קישור היומן מתחנת המידע');
  await page.waitForTimeout(700);
  await glide(page, yedion, 25);
  await yedion.click();
  await yedion.pressSequentially(YEDION_SEED_URL, { delay: 4 });
  await glide(page, page.getByRole('button', { name: 'חבר והמשך' }), 15);
  await pressOnly(page);
  mark('yedionTyped');
  // The fixture moves by whole weeks, so each lesson keeps its weekday (no lessons on Friday night).
  const fixtureDay = Date.parse('2026-12-01T12:00:00Z');
  await seedYedionSource(user.id, new Date(fixtureDay + Math.round((Date.now() - fixtureDay) / (7 * 864e5)) * 7 * 864e5));
  await page.goto(base + '/settings/sources');
  await settle(page);
  mark('connected');
  await page.waitForTimeout(2500);
});

// After the connect scene the account holds both synced sources. Make it look like a student mid-semester:
// the Moodle fixture moves by whole weeks to around today, plus planned study times and done practice sheets.
{
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  // The Moodle export day becomes today, and the account looks connected three weeks ago, so what is late reads as late.
  const days = Math.round((Date.now() - Date.parse('2026-11-29T12:00:00Z')) / 864e5);
  const sql = `update public.assignments set due_at = due_at + interval '${days} days', pre_connection = false where user_id = '${user.id}';
    update public.calendar_sources set connected_at = now() - interval '21 days' where user_id = '${user.id}';
    -- two upcoming assignments already started, so the board's "בעבודה" column is not empty (not today's: the home scene marks that one done)
    update public.assignments set status = 'in_progress' where id in (select id from public.assignments where user_id = '${user.id}' and due_at > now() + interval '1 day' order by due_at limit 2);`;
  console.log(execFileSync('docker', ['exec', 'supabase_db_Mysemester-test', 'psql', '-U', 'postgres', '-c', sql]).toString().trim());
  const { data: courses } = await admin.from('courses').select('id, name').eq('user_id', user.id).order('name').limit(4);
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const sunday = -new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).getDay();
  const plan = [[0, '10:00', 120], [1, '09:00', 90], [2, '17:00', 120], [3, '18:00', 90], [4, '10:00', 120], [5, '12:00', 180]];
  const ins = await admin.from('study_allocations').insert(plan.map(([d, start_time, duration_minutes], i) => ({ user_id: user.id, course_id: courses[i % courses.length].id, day: day(sunday + d), start_time, duration_minutes })));
  if (ins.error) throw new Error(ins.error.message);
  const at = (n) => new Date(Date.now() + n * 864e5).toISOString();
  const { data: all } = await admin.from('courses').select('id').eq('user_id', user.id);
  const sheets = all.flatMap((c, i) => [
    { user_id: user.id, course_id: c.id, label: 'תרגול 1', sort: 1, done_at: at(-9 + (i % 3)) },
    { user_id: user.id, course_id: c.id, label: 'תרגול 2', sort: 2, done_at: at(-3 + (i % 3)) },
  ]);
  const sh = await admin.from('practice_sheets').insert(sheets);
  if (sh.error) throw new Error(sh.error.message);
}

await scene('home', real, async (page, mark) => {
  await page.goto(base + '/');
  await settle(page);
  mark('start');
  await page.waitForTimeout(1200);
  const dm = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit' }).replace('/', '.');
  const today = page.getByRole('region', { name: 'מה על הפרק' }).locator('li').filter({ hasText: dm }).first().getByRole('checkbox');
  await glide(page, today, 35);
  await page.waitForTimeout(300);
  mark('click');
  await today.click();
  await page.waitForTimeout(2500);
  mark('end');
});

await scene('study', real, async (page, mark) => {
  await page.goto(base + '/');
  await settle(page);
  mark('start');
  const add = page.getByRole('button', { name: '+ זמן לימוד' });
  await glide(page, add, 25);
  await add.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.waitForTimeout(500);
  mark('dialog');
  const target = dialog.getByLabel('על מה לעבוד');
  await target.selectOption({ label: (await target.locator('option').nth(1).innerText()).trim() });
  await page.waitForTimeout(300);
  await dialog.getByLabel('נושא (לא חובה)').pressSequentially('פרק 3', { delay: 60 });
  const tomorrow = new Date(Date.now() + 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  await dialog.getByLabel('יום').fill(tomorrow);
  await dialog.getByLabel('שעות').fill('2');
  await dialog.getByLabel('שעת התחלה (לא חובה)').fill('20:00');
  await page.waitForTimeout(400);
  const save = dialog.getByRole('button', { name: 'שמור' });
  await glide(page, save, 15);
  mark('save');
  await save.click();
  await dialog.waitFor({ state: 'hidden' });
  await settle(page);
  const card = page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' });
  const day = card.locator('summary').nth(1);
  await glide(page, day, 25);
  mark('expand');
  await day.click();
  await page.waitForTimeout(2500);
});

await scene('assignments', real, async (page, mark) => {
  await page.goto(base + '/assignments');
  await settle(page);
  mark('start');
  await page.mouse.move(1100, 420, { steps: 30 });
  await page.mouse.move(680, 420, { steps: 40 });
  await page.mouse.move(250, 420, { steps: 40 });
  await page.waitForTimeout(1000);
});

await scene('courses', real, async (page, mark) => {
  await page.goto(base + '/');
  await settle(page);
  const table = page.getByRole('heading', { name: /כל הקורסים/ });
  await table.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => scrollBy(0, -30));
  await page.waitForTimeout(500);
  mark('table');
  await page.mouse.move(900, 500, { steps: 40 });
  await page.waitForTimeout(1200);
  await page.goto(base + '/courses');
  await settle(page);
  mark('index');
  const link = page.locator('main a[href^="/courses/"]').first();
  await page.waitForTimeout(800);
  await glide(page, link, 30);
  await link.click();
  await page.waitForURL(/courses\/.+/);
  await settle(page);
  mark('course');
  await page.waitForTimeout(900);
  await page.mouse.wheel(0, 380);
  await page.waitForTimeout(1800);
});

await scene('calendar', real, async (page, mark) => {
  await page.goto(base + '/calendar');
  await settle(page);
  mark('start');
  await page.mouse.move(800, 600, { steps: 40 });
  await page.waitForTimeout(2500);
});

await scene('push', real, async (page, mark) => {
  await page.goto(base + '/settings/notifications');
  await settle(page);
  const btn = page.getByRole('button', { name: 'הפעל התראות במכשיר הזה' });
  await btn.waitFor({ timeout: 15000 });
  await btn.scrollIntoViewIfNeeded();
  await settle(page);
  mark('start');
  await glide(page, btn, 30);
  await page.waitForTimeout(200);
  mark('press');
  await pressOnly(page);
  await page.waitForTimeout(2500);
  // Headless Chromium reports notifications as blocked; show the screen a new visitor sees. Nothing is clicked.
}, () => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));

await scene('bell', real, async (page, mark) => {
  await page.goto(base + '/');
  await settle(page);
  mark('start');
  const bell = page.getByRole('button', { name: /תזכורות/ }).first();
  await glide(page, bell, 25);
  mark('click');
  await bell.click();
  await page.waitForTimeout(3000);
});

const marksPath = out + 'marks.json';
const old = existsSync(marksPath) ? JSON.parse(readFileSync(marksPath, 'utf8')) : {};
writeFileSync(marksPath, JSON.stringify({ ...old, ...marks }, null, 1));
} finally {
  await browser.close();
  await deleteTestUser(user.id);
}
