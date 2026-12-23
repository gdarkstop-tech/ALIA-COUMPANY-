import { expect, test } from '@playwright/test';
import { API_URL, byId, shot, signInMobile } from './helpers';

/**
 * Flow H — slow and interrupted internet (browser simulation, not a phone on a mobile network).
 * Nothing may hang without an explanation, and a write whose answer was lost must not be repeated
 * behind the person's back.
 */
test.describe('Flow H — slow and interrupted internet', () => {
  test('H1 — losing the connection is announced; retry works after it returns', async ({ page, context }) => {
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    await expect(byId(page, 'offline-banner')).toBeHidden();

    await context.setOffline(true);
    await expect(byId(page, 'offline-banner')).toContainText('No internet connection');
    await byId(page, 'home-tetrasol').click();
    const retry = page.getByRole('button', { name: 'Try again' }).filter({ visible: true }).first();
    await expect(retry).toBeVisible();
    await expect(page.getByText("We couldn't reach Dress My Wound").filter({ visible: true }).first()).toBeVisible();
    await shot(page, 'H01-offline');

    await context.setOffline(false);
    await expect(byId(page, 'offline-banner')).toBeHidden();
    if (await retry.isVisible()) await retry.click();
    await expect(byId(page, 'product-grid')).toBeVisible();
  });

  test('H2 — a write whose answer is lost is sent once and the screen tells the truth', async ({ page }) => {
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto('/patient/product/demo-tetrasol-placeholder-a');
    await expect(byId(page, 'product-detail')).toBeVisible();
    // The server carries the request out, then the connection drops before the answer arrives.
    let sent = 0;
    await page.route(`${API_URL}/v1/store/cart/**`, async (route) => {
      if (route.request().method() === 'GET' || route.request().method() === 'OPTIONS') return route.continue();
      sent += 1;
      await route.fetch();
      await route.abort('connectionreset');
    });
    await byId(page, 'add-to-cart').click();
    await expect.poll(() => sent).toBe(1);
    await expect(page.getByText('Check whether it was saved before you try again').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText('Added to cart')).toBeHidden();
    await shot(page, 'H02-answer-lost');
    await page.waitForTimeout(3_000);
    expect(sent, 'writes are never repeated automatically').toBe(1);
    await page.unrouteAll();
    // The real state is one tap away: the cart holds the item exactly as the server saved it.
    await page.goto('/patient/cart');
    await expect(byId(page, 'cart-line-demo-tetrasol-placeholder-a')).toBeVisible();
  });

  test('H3 — the app stays usable on a slow mobile connection', async ({ page, context }) => {
    // The installed app carries its own code, so only its API traffic is slowed here.
    await page.route(`${API_URL}/**`, async (route) => {
      await new Promise((r) => setTimeout(r, 1_500));
      await route.continue().catch(() => undefined);
    });
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    const started = Date.now();
    await expect(byId(page, 'patient-home')).toBeVisible({ timeout: 30_000 });
    test.info().annotations.push({ type: 'home after sign-in, 1.5 s delay per request', description: `${Date.now() - started} ms` });
    await byId(page, 'home-tetrasol').click();
    await expect(byId(page, 'product-grid')).toBeVisible({ timeout: 30_000 });
    await context.unrouteAll();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});

test.describe('Flow H — Arabic', () => {
  test.use({ locale: 'ar-EG' });
  test('H4 — the offline message is in Arabic, right to left', async ({ page, context }) => {
    await page.goto('/sign-in');
    await expect(byId(page, 'sign-in-email')).toBeVisible();
    await context.setOffline(true);
    await expect(byId(page, 'offline-banner')).toContainText('لا يوجد اتصال بالإنترنت');
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
    await shot(page, 'H04-offline-ar');
    await context.setOffline(false);
    await expect(byId(page, 'offline-banner')).toBeHidden();
  });
});
