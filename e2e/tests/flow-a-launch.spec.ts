import { expect, test } from '@playwright/test';
import { byId, DEMO_PASSWORD, submitSignIn } from './helpers';

/**
 * Flow A (launch) — the way it happens on a phone: the app opens at its first screen, already knows that nobody
 * is signed in, and is never reloaded afterwards. The other flows open /sign-in directly, which starts with an
 * empty memory and hid a first sign-in that succeeded on the server and then returned to Welcome.
 */
test('Flow A — opening the app, signing in, and changing accounts without a reload', async ({ page }) => {
  const signInFromWelcome = async (email: string) => {
    await expect(byId(page, 'welcome-screen')).toBeVisible();
    await byId(page, 'welcome-sign-in').click();
    await byId(page, 'sign-in-email').fill(email);
    await byId(page, 'sign-in-password').fill(DEMO_PASSWORD);
    await submitSignIn(page, 'sign-in-submit');
  };

  await page.goto('/');
  await signInFromWelcome('patient.demo@demo.ghayarly.test');
  await expect(byId(page, 'patient-home')).toBeVisible();

  await byId(page, 'tab-me').click();
  await byId(page, 'sign-out').click();
  await signInFromWelcome('doctor.demo@demo.ghayarly.test');
  await expect(byId(page, 'clinician-dashboard')).toBeVisible();
});
