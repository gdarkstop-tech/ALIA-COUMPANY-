import { expect, test } from '@playwright/test';
import { apiSession, axe, byId, DEMO_PASSWORD, shot, signInMobile } from './helpers';

/** ADR 0040: once a visit's hour has passed, the question "did they come?" goes to the clinician. */
const DOCTOR = 'doctor.demo@demo.ghayarly.test';
const NURSE = 'nurse.demo@demo.ghayarly.test';

async function waiting(email: string) {
  const api = await apiSession(email, DEMO_PASSWORD);
  const rows = (await (await api.get('/v1/provider/me/appointments?scope=upcoming')).json()) as { id: string; awaitsOutcome: boolean }[];
  return rows.filter((a) => a.awaitsOutcome).map((a) => a.id).reverse();
}

test.describe('Flow O — did the patient come?', () => {
  test('O1 — a doctor is asked on every page, can wait, records why nobody came, and corrects a mistake', async ({ page }) => {
    test.setTimeout(120_000);
    const before = await waiting(DOCTOR);
    test.skip(!before.length, 'the demo day adds a visit that has just passed; this database has none');
    await signInMobile(page, DOCTOR);
    await expect(byId(page, 'outcome-section')).toBeVisible();
    // The home asks by itself; the notice is for the other pages.
    await expect(byId(page, 'outcome-notice')).toHaveCount(0);
    await axe(page, 'outcome-home');
    await byId(page, 'tab-earnings').click();
    await expect(byId(page, 'outcome-notice')).toBeVisible();
    await shot(page, 'O01-notice');
    await axe(page, 'outcome-notice');
    await byId(page, 'outcome-later').click();
    await expect(byId(page, 'outcome-notice')).toHaveCount(0);
    await byId(page, 'tab-me').click();
    await expect(byId(page, 'outcome-notice')).toHaveCount(0);
    await byId(page, 'tab-home').click();
    await byId(page, 'outcome-0-no').click();
    await expect(byId(page, 'missed-save')).toBeDisabled();
    await byId(page, 'missed-UNABLE').click();
    await expect(byId(page, 'missed-refund')).toBeVisible();
    await byId(page, 'missed-SILENT').click();
    await expect(byId(page, 'missed-refund')).toHaveCount(0);
    await expect(byId(page, 'missed-reason')).toHaveValue('Did not come and did not call');
    await shot(page, 'O02-reason');
    await axe(page, 'outcome-reason');
    await byId(page, 'missed-save').click();
    await expect(byId(page, 'missed-sheet')).toHaveCount(0);
    await expect.poll(async () => (await waiting(DOCTOR)).length).toBe(before.length - 1);
    // Answered by mistake: the visit's own page puts it right.
    await page.goto(`/clinician/appointment/${before[0]}`);
    await expect(byId(page, 'appointment-status')).toHaveText('Marked as missed');
    await byId(page, 'appointment-correct').click();
    await expect(byId(page, 'appointment-status')).toHaveText('Completed');
    await expect(byId(page, 'appointment-correct')).toContainText('did not come');
  });

  test('O2 — a nurse closes a finished visit with one tap, without opening it', async ({ page }) => {
    const before = await waiting(NURSE);
    test.skip(!before.length, 'the demo day adds a visit that has just passed; this database has none');
    await signInMobile(page, NURSE);
    await byId(page, 'outcome-0-yes').click();
    await expect.poll(async () => (await waiting(NURSE)).length).toBe(before.length - 1);
    if (before.length === 1) await expect(byId(page, 'outcome-section')).toHaveCount(0);
  });
});
