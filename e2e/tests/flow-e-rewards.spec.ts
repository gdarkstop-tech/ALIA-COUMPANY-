import { expect, test } from '@playwright/test';
import { apiSession, axe, DEMO_PASSWORD, shot, submitSignIn } from './helpers';

/** ADR 0042: the owner sets what staying in the app is worth, and sees what it costs. */
const ADMIN = 'admin.demo@demo.ghayarly.test';

test.describe('Flow E — rewards', () => {
  test('ER1 — figures are changed, checked and written down', async ({ page }) => {
    const api = await apiSession(ADMIN, DEMO_PASSWORD);
    const before = await (await api.get('/v1/admin/rewards')).json();
    try {
      await api.put('/v1/admin/rewards/steps/nurse_bonus', { data: { steps: [{ visits: 10, value: 4000 }] } });
      await page.goto('/login');
      await page.getByTestId('admin-email').fill(ADMIN);
      await page.getByTestId('admin-password').fill(DEMO_PASSWORD);
      await submitSignIn(page, 'admin-submit');
      await page.getByTestId('nav-rewards').click();
      await expect(page.getByTestId('rewards-money').getByTestId('rewards-left')).toHaveCount(3);
      // A second step below the first is refused before it is sent.
      await page.getByTestId('nurse_bonus-add').click();
      await page.getByTestId('nurse_bonus-visits-1').fill('5');
      await page.getByTestId('nurse_bonus-value-1').fill('60');
      await expect(page.getByTestId('nurse_bonus-save')).toBeDisabled();
      await page.getByTestId('nurse_bonus-visits-1').fill('20');
      await expect(page.getByTestId('bonus-total')).toContainText('100');
      await page.getByTestId('nurse_bonus-save').click();
      await expect.poll(async () => (await (await api.get('/v1/admin/rewards')).json()).nurseBonus).toEqual([{ visits: 10, value: 4000 }, { visits: 20, value: 6000 }]);
      // Health records and reviews are a badge only: there is no field for a gift.
      await expect(page.getByTestId('gift-P_HEALED')).toHaveCount(0);
      if (before.achievements.find((x: { code: string }) => x.code === 'P_VISITS_10').giftPercent === null) {
        await expect(page.getByTestId('undecided-P_VISITS_10')).toBeVisible();
        await page.getByTestId('decide-P_VISITS_10').click();
      }
      await page.getByTestId('gift-P_VISITS_10').fill('12');
      await page.getByTestId('save-P_VISITS_10').click();
      await expect.poll(async () => (await (await api.get('/v1/admin/rewards')).json()).achievements.find((a: { code: string }) => a.code === 'P_VISITS_10').giftPercent).toBe(12);
      await shot(page, 'E-rewards');
      await axe(page, 'admin-rewards');
    } finally {
      await api.put('/v1/admin/rewards/steps/nurse_bonus', { data: { steps: before.nurseBonus } });
      const a = before.achievements.find((x: { code: string }) => x.code === 'P_VISITS_10');
      await api.put('/v1/admin/rewards/achievements/P_VISITS_10', { data: { threshold: a.threshold, giftPercent: a.giftPercent, active: a.active } });
    }
  });
});
