import { expect, test } from '@playwright/test';
import { apiSession, axe, byId, DEMO_PASSWORD, shot, signInMobile } from './helpers';

/** ADR 0042: staying inside the app is worth something, to a patient, a nurse and a doctor. */
const PATIENT = 'patient.demo@demo.ghayarly.test';
const NURSE = 'nurse.demo@demo.ghayarly.test';
const DOCTOR = 'doctor.demo@demo.ghayarly.test';
type Achievement = { code: string; earnedAt: string | null; isNew: boolean; giftPercent: number | null; value: number; threshold: number };
type Rewards = { achievements: Achievement[]; gifts: { percent: number }[]; together: { userId: string; visits: number; feeOffPercent: number }[]; bonus: { done: number; steps: unknown[] } | null; month: { reviews: number } | null };
const ADMIN = 'admin.demo@demo.ghayarly.test';
/** What is given is the owner's choice and starts as nothing: these tests choose a figure, look, and take it back. */
async function chosen(ladder: 'together' | 'nurse_bonus', steps: { visits: number; value: number }[], look: () => Promise<void>) {
  const admin = await apiSession(ADMIN, DEMO_PASSWORD);
  const before = (await (await admin.get('/v1/admin/rewards')).json()) as { flags: { program: boolean; nurseBonus: boolean }; together: unknown[]; nurseBonus: unknown[] };
  const flag = (enabled: boolean) => admin.patch('/v1/admin/features/rewards.nurse_bonus', { data: { enabled, evidenceRef: 'E2E-REWARDS' } });
  test.skip(!before.flags.program, 'the rewards are switched off here');
  try {
    expect((await admin.put(`/v1/admin/rewards/steps/${ladder}`, { data: { steps } })).ok()).toBe(true);
    if (ladder === 'nurse_bonus') expect((await flag(true)).ok()).toBe(true);
    await look();
  } finally {
    await admin.put(`/v1/admin/rewards/steps/${ladder}`, { data: { steps: ladder === 'together' ? before.together : before.nurseBonus } });
    if (ladder === 'nurse_bonus') await flag(before.flags.nurseBonus);
  }
}
const rewards = async (email: string) => {
  const api = await apiSession(email, DEMO_PASSWORD);
  return { api, r: (await (await api.get('/v1/me/rewards')).json()) as Rewards };
};

test.describe('Flow Q — staying in the app', () => {
  test('Q1 — a patient hears of a new achievement, opens it, and it is news only once', async ({ page }) => {
    const { r } = await rewards(PATIENT);
    test.skip(!r.achievements.length, 'the rewards are switched off here');
    await signInMobile(page, PATIENT);
    if (r.achievements.some((a) => a.isNew)) await byId(page, 'reward-news-open').click();
    else await page.goto('/settings/achievements');
    await expect(byId(page, 'achievements')).toBeVisible();
    for (const a of r.achievements.filter((x) => x.earnedAt)) await expect(byId(page, 'earned').getByTestId(`badge-${a.code}`)).toBeVisible();
    const missing = r.achievements.find((a) => !a.earnedAt && a.code === 'P_ORDERS_3')!;
    await byId(page, 'badge-P_ORDERS_3').click();
    await expect(byId(page, 'badge-sheet')).toContainText('3 store orders delivered');
    await expect(byId(page, 'badge-sheet')).toContainText(`${missing.value} of ${missing.threshold}`);
    await page.waitForTimeout(400);
    await axe(page, 'badge-sheet');
    await byId(page, 'badge-go').click();
    await expect(page).toHaveURL(/\/patient\/store/);
    await page.goto('/patient');
    await expect(byId(page, 'patient-board')).toBeVisible();
    await expect(byId(page, 'reward-news')).toHaveCount(0);
    await page.goto('/settings/achievements');
    await expect(byId(page, 'why-inside')).toBeVisible();
    // What is given is not decided yet, so the page promises nothing.
    if (r.achievements.every((x) => x.giftPercent === null)) await expect(byId(page, 'achievements')).not.toContainText(/gift|% off/i);
    await shot(page, 'Q01-achievements-patient');
    await axe(page, 'achievements');
  });

  test('Q2 — booking the same person again keeps the address; a lower fee shows only once the owner has chosen one', async ({ page }) => {
    const { api, r } = await rewards(PATIENT);
    test.skip(!r.achievements.length, 'the rewards are switched off here');
    const past = (await (await api.get('/v1/appointments?scope=past')).json()) as { id: string; status: string; provider: { userId: string }; visit: { address: string } | null }[];
    const last = past.find((a) => a.status === 'COMPLETED' && a.visit?.address);
    test.skip(!last, 'needs the demo months');
    await signInMobile(page, PATIENT);
    const again = async () => {
      await page.goto(`/patient/appointments/${last!.id}`);
      await byId(page, 'book-again').click();
      await expect(byId(page, 'booking-street')).toHaveValue(last!.visit!.address);
      // The visit's made-up number cannot be booked with, so the one on the profile stays.
      await expect(byId(page, 'booking-phone')).toHaveValue(/^201[0125]\d{8}$/);
    };
    await again();
    await expect(page.getByText('staying with the same person')).toHaveCount(0);
    await chosen('together', [{ visits: 2, value: 50 }], async () => {
      await page.goto('/patient');
      await again();
      await expect(byId(page, 'price-saved')).toContainText('staying with the same person');
      await shot(page, 'Q02-book-again');
    });
  });

  test('Q3 — a nurse has achievements; a bonus of the month shows only once the owner has chosen one', async ({ page }) => {
    const { api, r } = await rewards(NURSE);
    test.skip(!r.achievements.length, 'the rewards are switched off here');
    await signInMobile(page, NURSE);
    await expect(byId(page, 'clinician-dashboard')).toBeVisible();
    await expect(byId(page, 'home-bonus')).toHaveCount(0);
    // Out of reach for the demo, so nothing is written in its earnings.
    await chosen('nurse_bonus', [{ visits: 400, value: 100 }], async () => {
      const bonus = ((await (await api.get('/v1/me/rewards')).json()) as Rewards).bonus!;
      await page.goto('/clinician');
      await byId(page, 'home-bonus').click();
      await expect(byId(page, 'nurse-bonus')).toBeVisible();
      await expect(byId(page, 'bonus-done')).toContainText(bonus.done ? new RegExp(`${bonus.done === 1 ? 'One' : bonus.done} visits? this month`) : 'A new month begins');
      await shot(page, 'Q03-bonus');
      await axe(page, 'nurse-bonus');
    });
  });

  test('Q4 — doctor and nurse of the month show on the patient’s home and on their own pages', async ({ page }) => {
    const api = await apiSession(PATIENT, DEMO_PASSWORD);
    const titles = (await (await api.get('/v1/rewards/month-titles')).json()) as { type: string; userId: string; nameEn: string }[];
    test.skip(!titles.length, 'nobody reached the title last month');
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'month-titles')).toContainText(titles[0]!.nameEn);
    await axe(page, 'month-titles');
    await shot(page, 'Q04-month-titles');
    await byId(page, `month-${titles[0]!.type}`).click();
    await expect(byId(page, 'provider-profile')).toBeVisible();
    await expect(byId(page, 'month-mark')).toBeVisible();
    await expect(byId(page, 'provider-badges')).toBeVisible();
    await expect(byId(page, 'provider-badges')).not.toContainText('your');
  });

  test('Q5 — a doctor has achievements and the way to the title, and no money for more visits', async ({ page }) => {
    const { r } = await rewards(DOCTOR);
    test.skip(!r.achievements.length, 'the rewards are switched off here');
    expect(r.bonus).toBeNull();
    await signInMobile(page, DOCTOR);
    await page.goto('/settings/achievements');
    await expect(byId(page, 'month-way')).toBeVisible();
    await expect(byId(page, 'nurse-bonus')).toHaveCount(0);
    await axe(page, 'achievements-doctor');
  });
});
