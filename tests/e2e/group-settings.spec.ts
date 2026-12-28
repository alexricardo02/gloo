import { test, expect, url } from './fixtures';
import type { Browser, Page } from '@playwright/test';
import { callE2eApi, freshUser, registerAndSignIn } from './helpers/auth';
import de from '../../messages/de.json';
import en from '../../messages/en.json';
import es from '../../messages/es.json';
import fr from '../../messages/fr.json';
import it from '../../messages/it.json';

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

/**
 * At 390 px, in every language, the title has its own row below the back and
 * skip buttons, so it cannot run into them, and the page does not scroll
 * sideways.
 */
async function expectHeaderToFit(page: Page, titleKey: 'title' | 'editGroupTitle') {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [locale, messages] of Object.entries({ de, en, es, fr, it })) {
    await page.goto(url(locale, '/profile/create-group'));
    await expect(page.locator('h1')).toHaveText(messages.CreateGroup[titleKey]);
    await expect(page.getByTestId('skip-create-group-btn')).toBeVisible();

    const problems = await page.evaluate(() => {
      // The box of the text itself, which can be wider than its element.
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('h1')!);
      const title = range.getBoundingClientRect();
      const found: string[] = [];
      for (const selector of ['button[aria-label="Back"]', '[data-testid="skip-create-group-btn"]']) {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        if (title.top < box.bottom) found.push(`title is not below ${selector}`);
        if (box.right > window.innerWidth) found.push(`${selector} is off screen`);
      }
      if (title.right > window.innerWidth) found.push('title is off screen');
      if (document.documentElement.scrollWidth > window.innerWidth) found.push('horizontal scroll');
      return found;
    });
    expect.soft(problems, locale).toEqual([]);
  }
}

test('the title of the create screen fits next to back and skip', async ({ browser }) => {
  const page = await signedInPage(browser);
  await expectHeaderToFit(page, 'title');
  await page.context().close();
});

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

test('saving waits for a requested location and then sends it', async ({ browser }) => {
  const page = await signedInPage(browser);
  // The test decides when, and how, the browser answers a position request.
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (success, error, options) => {
      Object.assign(window, { positionRequest: { success, error, timeout: options?.timeout } });
    };
  });
  type Controlled = {
    positionRequest: { success: (p: unknown) => void; error: (e: unknown) => void; timeout?: number };
  };
  const submit = page.getByTestId('create-group-submit');
  const update = page.getByTestId('update-location-btn');

  await openEditScreen(page);
  await update.click();
  await expect(submit).toBeDisabled();
  expect(await page.evaluate(() => (window as unknown as Controlled).positionRequest.timeout)).toBe(15_000);

  // Code 3 is a timeout.
  await page.evaluate(() => (window as unknown as Controlled).positionRequest.error({ code: 3 }));
  await expect(page.getByText("We couldn't get your location.", { exact: false })).toBeVisible();
  await expect(submit).toBeEnabled();

  await update.click();
  await expect(submit).toBeDisabled();
  await page.evaluate(() =>
    (window as unknown as Controlled).positionRequest.success({ coords: { latitude: 48.137, longitude: 11.575 } }),
  );
  await expect(page.getByText('Your new location will be applied when you save.')).toBeVisible();
  await expect(submit).toBeEnabled();

  const [save] = await Promise.all([
    page.waitForRequest((request) => !!request.headers()['content-type']?.startsWith('multipart/form-data')),
    submit.click(),
  ]);
  expect(save.postData()).toMatch(/latitude"\r\n\r\n48\.137\r\n/);
  expect(save.postData()).toMatch(/longitude"\r\n\r\n11\.575\r\n/);
  await page.waitForURL('**/en/search-groups');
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

test('the title of the edit screen fits next to back and skip', async ({ browser }) => {
  const page = await signedInPage(browser);
  await expectHeaderToFit(page, 'editGroupTitle');
  await page.context().close();
});
