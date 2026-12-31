import { expect, test } from '@playwright/test';
import { accountButton, byId, DEMO_PASSWORD, submitSignIn } from './helpers';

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

  await accountButton(page).click();
  await byId(page, 'sign-out').click();
  await signInFromWelcome('doctor.demo@demo.ghayarly.test');
  await expect(byId(page, 'clinician-dashboard')).toBeVisible();
});

/** A check that could not be made is not the answer "signed out": nobody is sent back to Welcome because of it. */
test('Flow A — a session check that fails offers another try and keeps the person signed in', async ({ page }) => {
  const check = '**/api/auth/get-session*';
  await page.goto('/');
  await byId(page, 'welcome-sign-in').click();
  await byId(page, 'sign-in-email').fill('patient.demo@demo.ghayarly.test');
  await byId(page, 'sign-in-password').fill(DEMO_PASSWORD);

  // The server is too busy to answer right after a correct sign-in.
  await page.route(check, (route) => route.fulfill({ status: 429, json: { message: 'Too many requests' } }));
  await submitSignIn(page, 'sign-in-submit');
  await expect(byId(page, 'gate-problem')).toBeVisible();
  await expect(byId(page, 'welcome-screen')).toHaveCount(0);
  await page.unroute(check);
  await byId(page, 'gate-problem').getByRole('button').click();
  await expect(byId(page, 'patient-home')).toBeVisible();

  // The app is opened again with no connection to the server.
  await page.route(check, (route) => route.abort());
  await page.goto('/');
  await expect(byId(page, 'gate-problem')).toBeVisible();
  await expect(byId(page, 'welcome-screen')).toHaveCount(0);
  await page.unroute(check);
  await byId(page, 'gate-problem').getByRole('button').click();
  await expect(byId(page, 'patient-home')).toBeVisible();
});

/** A server without a mail service (the free test link) must not promise a reset link that never arrives. */
test('Flow A — password reset says so when this version cannot send mail', async ({ page }) => {
  await page.route('**/v1/system/status', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, integrations: { ...body.integrations, email: 'NOT_CONFIGURED' } } });
  });
  await page.goto('/forgot-password');
  await expect(byId(page, 'reset-no-mail')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Send code|إرسال الرمز)$/ })).toBeDisabled();
});
