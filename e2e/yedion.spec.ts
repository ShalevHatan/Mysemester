import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedMoodleSource, seedYedionSource } from '../tests/integration/helpers/sources';
import { readUsers, type Credentials } from './credentials';

const { b: userB, c: userC } = readUsers();
const YEDION_LABEL = 'קישור היומן מתחנת המידע';
const PHYSICS_YEDION = "פיזיקה להנדסת תכנה ל'";
const PHYSICS_MOODLE = 'פיזיקה להנדסת תכנה';

// User C gets Moodle then the Yedion (dates moved to today), so the merge test runs once, in order.
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await seedMoodleSource(userC.id);
  await seedYedionSource(userC.id);
});

async function signIn(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

const yedionSection = (page: Page) => page.getByRole('region', { name: 'ידיעון (תחנת המידע)' });

test('an http Yedion link shows the Yedion message and saves nothing', async ({ page }) => {
  await signIn(page, userB);
  await page.goto('/settings/sources');
  const section = yedionSection(page);
  await expect(
    section.getByText('בתחנת המידע, העתק את הקישור לסנכרון היומן האישי (הקישור שמוסיפים ליומן Google) והדבק אותו כאן.'),
  ).toBeVisible();
  await section
    .getByLabel(YEDION_LABEL)
    .fill('http://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=1&Google_Token=x');
  await section.getByRole('button', { name: 'חבר', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'זה לא קישור היומן האישי מתחנת המידע' }),
  ).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'מקורות', level: 1 })).toBeFocused();
  // The pasted link is never echoed back.
  expect(await page.content()).not.toContain('Google_Token');
  await page.reload();
  await expect(yedionSection(page).getByLabel(YEDION_LABEL)).toBeVisible();
});

test('a synced student sees the Yedion card with session and exam counts', async ({ page }) => {
  await signIn(page, userC);
  await page.goto('/settings/sources');
  const section = yedionSection(page);
  await expect(section.getByText('מחובר · info.braude.ac.il')).toBeVisible();
  await expect(section.getByText('195 שיעורים, 6 מבחנים')).toBeVisible();
  await expect(section.getByText('עודכן לאחרונה:')).toBeVisible();
  await expect(section.getByRole('button', { name: 'רענן עכשיו' })).toBeVisible();
  const content = await page.content();
  for (const secret of ['Google_Token', 'Google_InnerID', 'seedyedion', 'fireflyweb']) {
    expect(content).not.toContain(secret);
  }
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Disconnect asks first, with the Yedion copy; cancel keeps the source.
  await section.getByRole('button', { name: 'נתק' }).click();
  const confirm = page.getByRole('group', { name: 'לנתק את הידיעון? השיעורים יוסרו, המבחנים והקורסים יישארו.' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'ביטול' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(section.getByText('195 שיעורים, 6 מבחנים')).toBeVisible();
});

test('a course waiting for a match is merged into its Moodle twin', async ({ page }) => {
  await signIn(page, userC);
  await page.goto('/settings/sources');
  const list = page.getByRole('region', { name: 'קורסים לאישור התאמה' });
  const row = list.getByRole('group', { name: PHYSICS_YEDION, exact: true });
  await expect(row).toBeVisible();
  // Only coded courses are offered: the other Yedion-only courses are not.
  const select = row.getByLabel('זה אותו קורס כמו…');
  await expect(select.locator('option', { hasText: 'מבוא לפיזיקה אקדמית להנדסת תכנה' })).toHaveCount(0);
  await select.selectOption({ label: PHYSICS_MOODLE });
  await row.getByRole('button', { name: 'חבר', exact: true }).click();

  await expect(page.getByRole('status').filter({ hasText: 'הקורסים חוברו' })).toHaveCount(1);
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'קורסים לאישור התאמה' })).toBeFocused();
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a course kept separate leaves the list', async ({ page }) => {
  await signIn(page, userC);
  await page.goto('/settings/sources');
  const list = page.getByRole('region', { name: 'קורסים לאישור התאמה' });
  const row = list.getByRole('group').first();
  const name = await row.getAttribute('aria-label');
  await row.getByRole('button', { name: 'קורס נפרד' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'הקורס נשמר כנפרד' })).toHaveCount(1);
  await expect(list.getByRole('group', { name: name!, exact: true })).toHaveCount(0);
});

test('home lists upcoming exams with an unset location and the not-registered tag', async ({ page }) => {
  await signIn(page, userC);
  // The nearest exam is the card's headline; the rest are its compact list.
  const exams = page.getByRole('region', { name: 'המבחן הקרוב' });
  await expect(exams).toBeVisible();
  // The Yedion's own freshness, separate from Moodle's line on the list below.
  await expect(exams.getByText('עודכן לאחרונה:')).toBeVisible();
  const midterm2 = exams.getByRole('listitem').filter({ hasText: 'בוחן אמצע — מועד ב׳' });
  await expect(midterm2).toContainText('כריית נתונים ומערכות לומדות');
  await expect(midterm2).toContainText('מיקום טרם נקבע');
  await expect(midterm2).toContainText('לא רשום');
  // Moed A exams are over 60 days after the fixture's export day.
  await expect(exams.getByText('מועד א׳')).toHaveCount(0);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
