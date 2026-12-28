import { test, expect, url } from './fixtures';
import type { Browser, Page } from '@playwright/test';
import { callE2eApi, freshUser, registerAndSignIn } from './helpers/auth';

/**
 * Group form and preferences. One user of its own, first without a group and
 * then with one, so the tests run in order. Playwright grants no geolocation
 * permission, so every position request is denied.
 */
test.describe.configure({ mode: 'serial' });

const user = freshUser('settings');
let session: Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>;

// A 1x1 PNG.
const PHOTO = {
  name: 'crew.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64',
  ),
};

test.beforeAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await registerAndSignIn(page, baseURL!, user);
  session = await context.storageState();
  await context.close();
});

async function signedInPage(browser: Browser) {
  const context = await browser.newContext({ storageState: session });
  return context.newPage();
}

/** Collects alert texts and closes the dialogs. */
function watchAlerts(page: Page) {
  const alerts: string[] = [];
  page.on('dialog', async (dialog) => {
    alerts.push(dialog.message());
    await dialog.dismiss();
  });
  return alerts;
}

async function openEditScreen(page: Page) {
  await page.goto(url('en', '/profile/create-group'));
  // The stored handle shows that the group has been loaded into the form.
  await expect(page.locator('input[placeholder="@username"]').first()).toHaveValue(/settings_e2e/);
}

test('creating a group without geolocation support ends the saving state with a message', async ({ browser }) => {
  const page = await signedInPage(browser);
  await page.addInitScript(() => {
    delete (Object.getPrototypeOf(navigator) as { geolocation?: unknown }).geolocation;
  });
  const alerts = watchAlerts(page);

  await page.goto(url('en', '/profile/create-group'));
  const terms = page.locator('[data-testid="create-group-form"] input[type="checkbox"]').last();
  await expect(terms).toBeEnabled();
  await page.locator('[data-testid="group-photo-upload"]').setInputFiles(PHOTO);
  await expect(page.locator('img[alt="Upload index 0"]')).toBeVisible();
  await terms.check();
  await page.locator('[data-testid="create-group-submit"]').click();

  await expect.poll(() => alerts).toEqual(['We need your location to create your group. Allow location access and try again.']);
  await expect(page.locator('[data-testid="create-group-submit"]')).toBeEnabled();
  await page.context().close();
});

test('editing saves without geolocation; only "update my location" asks for it', async ({ browser, baseURL }) => {
  await callE2eApi(baseURL!, 'create-group', user.email, 'Settings');
  const page = await signedInPage(browser);
  const alerts = watchAlerts(page);

  await openEditScreen(page);
  await page.locator('[data-testid="update-location-btn"]').click();
  await expect(page.getByText("We couldn't get your location.", { exact: false })).toBeVisible();

  await page.locator('[data-testid="create-group-submit"]').click();
  await page.waitForURL('**/en/search-groups');
  expect(alerts).toEqual([]);
  await page.context().close();
});

test('saving waits for the group to load, and a failed load can be retried', async ({ browser }) => {
  const page = await signedInPage(browser);
  // The first server action on this screen is the load; let it fail.
  let failLoad = true;
  await page.route('**/en/profile/create-group*', (route) =>
    failLoad && route.request().method() === 'POST' ? route.abort() : route.fallback(),
  );

  await page.goto(url('en', '/profile/create-group'));
  const terms = page.locator('[data-testid="create-group-form"] input[type="checkbox"]').last();
  await expect(page.getByTestId('load-retry-btn')).toBeVisible();
  await expect(terms).toBeDisabled();
  await expect(page.getByTestId('create-group-submit')).toHaveCount(0);

  failLoad = false;
  await page.getByTestId('load-retry-btn').click();
  await expect(page.getByTestId('create-group-submit')).toBeEnabled();
  await page.context().close();
});

test('a private group opened and saved without changes stays private', async ({ browser }) => {
  const page = await signedInPage(browser);
  const visibility = page.locator('input[name="publicProfile"]');
  const save = async () => {
    await page.getByTestId('create-group-submit').click();
    await page.waitForURL('**/en/search-groups');
  };

  await openEditScreen(page);
  await page.locator('label:has(input[name="publicProfile"])').click();
  await expect(visibility).not.toBeChecked();
  await save();

  await openEditScreen(page);
  await expect(visibility).not.toBeChecked();
  await save();

  await openEditScreen(page);
  await expect(visibility).not.toBeChecked();
  await page.context().close();
});

async function openPreferences(page: Page) {
  await page.goto(url('en', '/profile/preferences'));
  await expect(page.getByTestId('preferences-save')).toBeEnabled();
}

test('preferences saved with geolocation denied show success and survive a reload', async ({ browser }) => {
  const page = await signedInPage(browser);
  const alerts = watchAlerts(page);

  await openPreferences(page);
  await page.getByTestId('preferences-radius').fill('33');
  await page.getByTestId('preferences-save').click();
  await expect(page.getByTestId('preferences-save')).toHaveText('✓ Saved!');
  await page.waitForURL('**/en/search-groups');

  await openPreferences(page);
  await expect(page.getByTestId('preferences-radius')).toHaveValue('33');
  expect(alerts).toEqual([]);
  await page.context().close();
});

test('a failed save of the preferences is not reported as success', async ({ browser }) => {
  const page = await signedInPage(browser);
  const alerts = watchAlerts(page);

  await openPreferences(page);
  // Only the save sends a FormData (multipart) server action.
  await page.route('**/en/profile/preferences*', (route) =>
    route.request().headers()['content-type']?.startsWith('multipart/form-data') ? route.abort() : route.fallback(),
  );
  await page.getByTestId('preferences-save').click();

  await expect.poll(() => alerts).toEqual(['Error saving preferences.']);
  await expect(page.getByTestId('preferences-save')).toHaveText('Apply Preferences');
  // Longer than the redirect delay after a successful save.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/en\/profile\/preferences/);
  await page.context().close();
});
