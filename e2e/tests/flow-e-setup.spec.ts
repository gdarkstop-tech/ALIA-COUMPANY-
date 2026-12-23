import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_PASSWORD, shot, submitSignIn } from './helpers';

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByTestId('admin-email').fill(email);
  await page.getByTestId('admin-password').fill(DEMO_PASSWORD);
  await submitSignIn(page, 'admin-submit');
}
async function axe(page: Page) {
  await page.waitForTimeout(500);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

/**
 * Flow E-S — Owner Setup Center (ADR 0024). Development has no provider account, so every service
 * must read "Not configured", offer no test, and there must be nowhere to type a secret.
 */
test.describe.serial('Flow E-S — Owner Setup Center', () => {
  test('ES1 — honest states, setup steps, no secret fields', async ({ page }) => {
    await login(page, 'admin.demo@demo.ghayarly.test');
    await page.getByTestId('nav-setup').click();
    await expect(page.getByTestId('setup-note')).toBeVisible();
    for (const code of ['ANTHROPIC', 'OPENAI', 'GEMINI', 'QWEN', 'KIMI', 'GROK', 'MEDGEMMA', 'PAYMOB', 'EMAIL', 'SMS_TWILIO', 'SMS_VONAGE', 'OBJECT_STORAGE', 'APPLE_STOREKIT', 'GOOGLE_PLAY', 'PUSH']) {
      await expect(page.getByTestId(`setup-${code}`)).toHaveAttribute('data-state', 'NOT_CONFIGURED');
      await expect(page.getByTestId(`setup-${code}-test`)).toHaveCount(0);
    }
    await page.getByTestId('setup-PAYMOB-howto').locator('summary').click();
    await expect(page.getByTestId('setup-PAYMOB-howto')).toContainText('PAYMOB_HMAC_SECRET');
    await expect(page.getByTestId('setup-PAYMOB-howto')).toContainText('Missing');
    await expect(page.locator('main input')).toHaveCount(0);
    await axe(page);
    await shot(page, 'ES1-owner-setup');
  });

  test('ES2 — Arabic, right to left', async ({ page }) => {
    await login(page, 'admin.demo@demo.ghayarly.test');
    await page.goto('/setup');
    await page.getByTestId('admin-locale').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByTestId('setup-PAYMOB-state')).toHaveText('غير مُعد');
    await axe(page);
    await shot(page, 'ES2-owner-setup-arabic');
  });

  test('ES3 — other staff cannot open it', async ({ page }) => {
    await login(page, 'reviewer.demo@demo.ghayarly.test');
    await expect(page.getByTestId('nav-setup')).toHaveCount(0);
    await page.goto('/setup');
    await expect(page.getByTestId('setup-no-permission')).toBeVisible();
  });
});
