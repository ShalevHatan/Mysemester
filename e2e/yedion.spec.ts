import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
import { expect, test, type Page } from '@playwright/test';
import { seedMoodleSource, seedYedionSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { readUsers, type Credentials } from './credentials';

const { b: userB } = readUsers();
const YEDION_LABEL = 'קישור היומן מתחנת המידע';
const PHYSICS_YEDION = "פיזיקה להנדסת תכנה ל'";
const PHYSICS_MOODLE = 'פיזיקה להנדסת תכנה';

// The student gets Moodle then the Yedion (dates moved to today), so the merge test runs once, in order.
test.describe.configure({ mode: 'serial' });

// A student of this file's own, made here: the merge and "keep separate" tests use up the waiting
// courses, and a retry starts the file over. A new student each time gives the retry the same start.
let userC: TestUser;

test.beforeAll(async () => {
  userC = await createTestUser('e2e-yedion');
  await seedMoodleSource(userC.id);
  await seedYedionSource(userC.id);
});

test.afterAll(async () => {
  if (userC) await deleteTestUser(userC.id);
});

/** Signs in through the password form. */
async function signIn(page: Page, user: Credentials) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** The Yedion's section of the sources page. */
const yedionSection = (page: Page) => page.getByRole('region', { name: 'ידיעון (תחנת המידע)' });

test('an http Yedion link shows the Yedion message and saves nothing', async ({ page }) => {
  await signIn(page, userB);
  await page.goto('/settings/sources');
  const section = yedionSection(page);
  await expect(section.getByText('ודא שאתה מחובר לתחנת המידע', { exact: false })).toBeVisible();
  await expect(section.getByRole('link', { name: /תחנת המידע/ })).toHaveAttribute('href', 'https://info.braude.ac.il/yedion/fireflyweb.aspx');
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
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Disconnect asks first, with the Yedion copy; cancel keeps the source.
  await section.getByRole('button', { name: 'נתק' }).click();
  const confirm = page.getByRole('group', { name: 'לנתק את הידיעון? השיעורים יוסרו, המבחנים והקורסים יישארו.' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'ביטול' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(section.getByText('195 שיעורים, 6 מבחנים')).toBeVisible();
});

test('the home says a course waits for a match, and links to the list', async ({ page }) => {
  await signIn(page, userC);
  await page.goto('/');
  const banner = page.getByRole('status').filter({ hasText: 'יש קורסים לאישור התאמה' });
  await expect(banner).toContainText('קורס אחד מתחנת המידע מחכה שתבחר לאיזה קורס במודל הוא שייך.');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await banner.getByRole('link', { name: 'לאישור ההתאמה' }).click();
  await expect(page).toHaveURL(/\/settings\/sources#match-title$/);
  await expect(page.getByRole('heading', { name: 'קורסים לאישור התאמה' })).toBeVisible();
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
  // That was the last course to ask about: the heading says so and keeps the focus.
  await expect(page.getByRole('heading', { name: 'קורסים מהידיעון', exact: true })).toBeFocused();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Nothing left to ask about: the home no longer says so.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'השבוע שלי' })).toBeVisible();
  await expect(page.getByText('יש קורסים לאישור התאמה')).toHaveCount(0);
});

test('a course no Moodle course fits waits folded away, and can be kept separate', async ({ page }) => {
  await signIn(page, userC);
  await page.goto('/settings/sources');
  const name = 'מבוא לפיזיקה אקדמית להנדסת תכנה';
  const row = page.getByRole('group', { name, exact: true });
  // Not asked about: it sits under the folded list until opened.
  await expect(row).toBeHidden();
  await page.getByText(/^קורסים מהידיעון שעוד לא הופיעו במודל/).click();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'קורס נפרד' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'הקורס נשמר כנפרד' })).toHaveCount(1);
  await expect(row).toHaveCount(0);
});

test('the exams page lists upcoming exams with an unset location and the not-registered tag', async ({ page }) => {
  await signIn(page, userC);
  await page.goto('/exams');
  const exams = page.getByRole('region', { name: /מבחנים קרובים/ });
  await expect(exams).toBeVisible();
  const midterm2 = exams.getByRole('listitem').filter({ hasText: 'בוחן אמצע — מועד ב׳' });
  await expect(midterm2).toContainText('כריית נתונים ומערכות לומדות');
  await expect(midterm2).toContainText('מיקום טרם נקבע');
  await expect(midterm2).toContainText('לא רשום');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
