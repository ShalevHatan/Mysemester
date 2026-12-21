import { expect, test, type Page } from '@playwright/test';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

// Moving through next/link, or through a redirect() from a Server Action, changes the screen
// inside one document, and Next keeps the last screens in that document, hidden, so returning to
// them is instant. A student's screens must not outlive their session that way: a signed-out page
// reached inside the same document starts a new, empty one (components/shell/DocumentBoundary).
//
// getByText counts hidden elements too, so a count of 0 below means "nowhere in the document",
// not only "not on screen".
let userA: TestUser;
let userB: TestUser;
let itemsA: SeededHomeItems;

test.beforeAll(async () => {
  [userA, userB] = await Promise.all([createTestUser('e2e-boundary-a'), createTestUser('e2e-boundary-b')]);
  await seedMoodleSource(userA.id);
  itemsA = await seedHomeItems(userA.id);
});

test.afterAll(async () => {
  await Promise.all([userA, userB].filter(Boolean).map((u) => deleteTestUser(u.id)));
});

/** Signs in through the password form. */
async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** The screen's data has arrived: no visible "טוען…" line (earlier screens stay in the document, hidden). */
async function ready(page: Page) {
  await expect(page.getByText('טוען…').filter({ visible: true })).toHaveCount(0);
}

type Marked = Window & { __sameDocument?: boolean };
/** A mark on this document. Any full page load starts a new document without it. */
async function markDocument(page: Page) {
  await page.evaluate(() => {
    (window as Marked).__sameDocument = true;
  });
}
/** Whether the page is still the document that was marked: no full load has happened since. */
const sameDocument = (page: Page) => page.evaluate(() => (window as Marked).__sameDocument === true);

/** The marked document has been replaced by a new one. */
async function expectNewDocument(page: Page) {
  await expect
    .poll(async () => {
      try {
        return await sameDocument(page);
      } catch {
        // The page is navigating right now (the old document is being thrown away): ask again.
        return true;
      }
    })
    .toBe(false);
}

type NextWindow = Window & { next?: { router: { push: (href: string) => void }; __internal_src_page?: string } };

/** Changes the screen inside this document, as next/link does, to any path. */
async function moveInside(page: Page, path: string) {
  // window.next.router exists as soon as Next's script has loaded, but it answers only once the
  // router has mounted (hydration). A push sent before that, as right after page.goto(), fetches
  // the screen and then drops it without an error, and the address never changes. A mounted
  // router writes the page it shows on window.next, so that is what to wait for.
  await page.waitForFunction(() => (window as NextWindow).next?.__internal_src_page !== undefined);
  await page.evaluate((href) => (window as NextWindow).next!.router.push(href), path);
  await expect(page).toHaveURL(path);
}

/** A task of the first student, as the page shows it. */
const firstStudentsTask = (page: Page) => page.getByRole('main').getByText(itemsA.overdue, { exact: true }).first();

/** Neither the first student's email nor their task is anywhere on the page. */
async function expectNothingOfTheFirstStudent(page: Page) {
  await expect(page.getByText(userA.email)).toHaveCount(0);
  await expect(page.getByText(itemsA.overdue)).toHaveCount(0);
}

test('once the session has ended, a link inside the app opens the login page in a new document with nothing personal in it', async ({ page, context }) => {
  await signIn(page, userA);
  await expect(firstStudentsTask(page)).toBeVisible();
  await markDocument(page);

  await context.clearCookies();
  // The week card's "לתכנון השבוע": a next/link, so the screen changes inside the document.
  await page.locator('main a[href="/calendar"]').last().click();
  await expect(page).toHaveURL(/\/login$/);
  await expectNewDocument(page);
  await expect(page.getByRole('button', { name: 'כניסה עם Google' })).toBeVisible();
  await expectNothingOfTheFirstStudent(page);
});

test("a second student cannot sign in inside the first student's document, and finds nothing of the first", async ({ page, context }) => {
  // The first student opens several screens inside one document, so it holds them.
  await signIn(page, userA);
  await expect(firstStudentsTask(page)).toBeVisible();
  await markDocument(page);
  for (const path of ['/assignments', '/courses', '/']) {
    await moveInside(page, path);
    await ready(page);
  }
  expect(await sameDocument(page)).toBe(true);

  // Their session ends. No link leads to the password form (it exists for these tests), so the
  // router is asked for it directly: the hardest try at staying inside the same document.
  await context.clearCookies();
  await moveInside(page, '/login/password');
  await expectNewDocument(page);
  await expectNothingOfTheFirstStudent(page);

  await page.getByLabel('מייל').fill(userB.email);
  await page.getByLabel('סיסמה').fill(userB.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
  await ready(page);
  await expect(page.locator('bdi', { hasText: userB.email })).toBeVisible();

  // The screens the first student had open are rendered again, for the second student.
  for (const path of ['/assignments', '/courses', '/']) {
    await moveInside(page, path);
    await ready(page);
    await expectNothingOfTheFirstStudent(page);
  }
  await page.goBack();
  await ready(page);
  await expectNothingOfTheFirstStudent(page);
});

test('after signing out, going back shows the login page and not the previous screen', async ({ page }) => {
  await signIn(page, userA);
  await moveInside(page, '/assignments');
  await ready(page);
  await expect(firstStudentsTask(page)).toBeVisible();

  await page.getByRole('button', { name: 'יציאה' }).click();
  await expect(page).toHaveURL(/\/login(\?signed_out=1)?$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login(\?signed_out=1)?$/);
  await expectNothingOfTheFirstStudent(page);
});

test('a signed-in screen is sent with no-store, so the browser keeps no copy to go back to', async ({ page }) => {
  await signIn(page, userA);
  const response = await page.request.get('/assignments');
  expect(response.headers()['cache-control']).toContain('no-store');
});

test('a visitor who was never signed in, and a student signing in, stay in their document', async ({ page }) => {
  // The reload is only for a document that showed signed-in screens: never a loop on the login
  // page, and never in the middle of signing in.
  await page.goto('/login');
  await markDocument(page);
  await moveInside(page, '/login/password');
  await page.getByLabel('מייל').fill(userA.email);
  await page.getByLabel('סיסמה').fill(userA.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
  await ready(page);
  await expect(page.locator('bdi', { hasText: userA.email })).toBeVisible();
  expect(await sameDocument(page)).toBe(true);
});
