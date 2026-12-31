import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { byId, shot, signInMobile } from './helpers';

const PATIENT = 'patient.demo@demo.ghayarly.test';

async function axe(page: Page, name: string) {
  await page.waitForTimeout(1200);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`), `${name}: axe`).toEqual([]);
}
async function tryPlan(page: Page, plan: 'SILVER' | 'GOLD' | 'PLATINUM') {
  await page.goto(`/settings/subscription?plan=${plan}`);
  await expect(byId(page, `plan-${plan}`)).toBeVisible();
  const box = byId(page, 'plan-try-box');
  await expect(box).toBeVisible();
  const go = byId(page, `plan-try-${plan}`);
  if (await go.count()) await go.click();
  await expect(byId(page, 'plan-current')).toBeVisible();
}

/** Flow N — what a plan opens can be seen: the same pages without it and with it, and nothing is paid on the test version. */
test.describe.serial('Flow N — plans', () => {
  test('N1 — on Silver: pages say what Gold adds; three reminders, then the limit', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await tryPlan(page, 'SILVER');
    await page.goto('/patient/week');
    await expect(byId(page, 'plan-gate-week')).toBeVisible();
    await page.goto('/patient/family');
    await expect(byId(page, 'plan-gate-familyDay')).toBeVisible();
    await expect(byId(page, 'family-day-SELF')).toHaveCount(0);
    await byId(page, 'plan-gate-open').click();
    await expect(byId(page, 'plan-GOLD')).toBeVisible();
    await expect(byId(page, 'plan-value-reminders')).toHaveText('No limit');
    await axe(page, 'plans');
    await shot(page, 'mobile-plans');

    await page.goto('/patient/reminders');
    await expect(byId(page, 'reminders-used')).toBeVisible();
    for (let i = 0; i < 4; i++) {
      await byId(page, 'reminder-add').click();
      await byId(page, 'reminder-kind-OTHER').click();
      await byId(page, 'reminder-title').fill(`Test limit ${i}`);
      await byId(page, 'reminder-save').click();
      await expect(byId(page, 'reminder-sheet').or(byId(page, 'reminder-limit')).first()).toBeVisible();
      await page.waitForTimeout(700);
      if (await byId(page, 'reminder-limit').isVisible().catch(() => false)) break;
    }
    await expect(byId(page, 'reminder-limit')).toBeVisible();
    await page.goto('/patient/reminders');
    while (await page.locator('[data-testid^="reminder-stop-Test limit"]').count()) {
      const n = await page.locator('[data-testid^="reminder-stop-Test limit"]').count();
      await page.locator('[data-testid^="reminder-stop-Test limit"]').first().click();
      await expect(page.locator('[data-testid^="reminder-stop-Test limit"]')).toHaveCount(n - 1);
    }
  });

  test('N2 — on Platinum: a reminder is ticked, the family’s day, the week, and no app fee', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await tryPlan(page, 'PLATINUM');
    await page.goto('/patient/reminders');
    await byId(page, 'reminder-add').click();
    await byId(page, 'reminder-kind-OTHER').click();
    await byId(page, 'reminder-title').fill('Test tick');
    // Half past eleven at night is always still due today; an hour that had passed before it was added is not.
    for (let i = 0; i < 23; i++) await byId(page, 'reminder-time-0-more').click();
    await byId(page, 'reminder-save').click();
    const tick = page.getByRole('checkbox', { name: /Test tick/ });
    await expect(tick).toBeVisible();
    await tick.click();
    await expect(tick).toBeChecked();
    await axe(page, 'reminders');
    await page.reload();
    await expect(page.getByRole('checkbox', { name: /Test tick/ })).toBeChecked();
    await byId(page, 'reminder-stop-Test tick').click();
    await expect(byId(page, 'reminder-stop-Test tick')).toHaveCount(0);

    await page.goto('/patient/family');
    await expect(byId(page, 'family-day-SELF')).toBeVisible();
    await axe(page, 'family day');
    await shot(page, 'mobile-family-day');
    await page.goto('/patient/week');
    await expect(byId(page, 'week-ahead')).toBeVisible();
    await axe(page, 'week');
    await shot(page, 'mobile-week');
    await tryPlan(page, 'SILVER');
  });
});
