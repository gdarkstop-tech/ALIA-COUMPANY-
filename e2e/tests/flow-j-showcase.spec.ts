import { expect, test } from '@playwright/test';
import { apiSession, byId, DEMO_PASSWORD, shot, signInMobile, syntheticJpeg } from './helpers';

const PATIENT = 'patient.demo@demo.ghayarly.test';
const DOCTOR = 'doctor.demo@demo.ghayarly.test';
const NURSE = 'nurse.demo@demo.ghayarly.test';

/** Flow J — the opening, a profile photo, the store for clinicians, "care for me", reviews and ads. Synthetic data only. */
test.describe('Flow J — opening, photo, store, reviews and ads', () => {
  test('J1 — the app opens on the letter with the hand, then offers the two ways in', async ({ page }) => {
    await page.goto('/');
    await expect(byId(page, 'welcome-screen')).toBeVisible();
    await expect(byId(page, 'welcome-get-started')).toBeVisible();
    await expect(byId(page, 'welcome-get-started')).toBeInViewport();
    await expect(byId(page, 'welcome-sign-in')).toBeInViewport();
    await byId(page, 'welcome-sign-in').click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  });

  test('J2 — a doctor changes the photo but cannot take it away, opens the store, and is told what "care for me" does', async ({ page }) => {
    test.setTimeout(120_000);
    await signInMobile(page, DOCTOR);
    await expect(byId(page, 'clinician-dashboard')).toBeVisible();
    await byId(page, 'tab-me').click();
    await byId(page, 'edit-photo').click();
    const picture = await syntheticJpeg(page, 200);
    const chooser = page.waitForEvent('filechooser');
    await byId(page, 'photo-pick').click();
    await (await chooser).setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: picture });
    await expect(byId(page, 'toast')).toContainText('Photo saved');
    await expect(byId(page, 'photo-sheet')).toBeHidden();
    await expect(byId(page, 'edit-photo').locator('img').first()).toBeVisible();
    await shot(page, 'J02-photo');

    // Not a picture: refused with words, nothing changes.
    await byId(page, 'edit-photo').click();
    const second = page.waitForEvent('filechooser');
    await byId(page, 'photo-pick').click();
    await (await second).setFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a picture') });
    await expect(byId(page, 'photo-error')).toBeVisible();
    // Patients choose a doctor by face: it can be changed, not taken away.
    await expect(byId(page, 'photo-remove')).toHaveCount(0);
    await byId(page, 'sheet-close').click();
    await expect(byId(page, 'photo-sheet')).toBeHidden();

    await byId(page, 'care-for-me').click();
    await expect(byId(page, 'care-for-me-sheet')).toBeVisible();
    await expect(byId(page, 'care-for-me-confirm')).toBeVisible();
    await byId(page, 'care-for-me-sheet').getByRole('button', { name: 'Cancel' }).click();
    await expect(byId(page, 'care-for-me-sheet')).toBeHidden();

    await byId(page, 'tab-store').click();
    await expect(byId(page, 'ads-STORE')).toBeVisible();
    await expect(byId(page, 'ads-STORE')).toContainText('Ad');
    await shot(page, 'J02-doctor-store');
  });

  test('J2a — the patient’s bar: scan and assistant in it, the account above it, and nobody asks a patient about being a doctor', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'patient-home')).toBeVisible();
    for (const [tab, screen] of [['tab-health', 'my-health'], ['tab-scan', 'wounds'], ['tab-assistant', 'assistant-home'], ['tab-appointments', 'appointments-screen'], ['tab-store', 'tetrasol-store']] as const) {
      await byId(page, tab).click();
      await expect(byId(page, screen)).toBeVisible();
      await expect(byId(page, 'open-account')).toBeVisible();
    }
    await byId(page, 'store-more').scrollIntoViewIfNeeded();
    await expect(byId(page, 'store-more')).toContainText('More products are on the way');
    await shot(page, 'J02-store-more');
    await byId(page, 'open-account').click();
    await expect(byId(page, 'account-screen')).toBeVisible();
    await expect(byId(page, 'tab-home')).toBeVisible();
    await expect(byId(page, 'role-rows')).toHaveCount(0);
    await expect(byId(page, 'account-screen')).not.toContainText(/doctor or a nurse|how you use/i);
    await shot(page, 'J02-patient-account');
  });

  test('J2b — a patient can take the photo away again', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'patient-home')).toBeVisible();
    await byId(page, 'open-account').click();
    await byId(page, 'edit-photo').click();
    const picture = await syntheticJpeg(page, 200);
    const chooser = page.waitForEvent('filechooser');
    await byId(page, 'photo-pick').click();
    await (await chooser).setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: picture });
    await expect(byId(page, 'toast')).toContainText('Photo saved');
    await byId(page, 'edit-photo').click();
    await byId(page, 'photo-remove').click();
    await expect(byId(page, 'toast')).toContainText('Photo removed');
  });

  test('J3 — the patient reviews a finished visit, the nurse reports it, the team hides it with a reason', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const patient = await apiSession(PATIENT, DEMO_PASSWORD);
    const past = (await (await patient.get('/v1/appointments?scope=past')).json()) as { id: string; status: string; can: { review: boolean } }[];
    const visit = past.find((a) => a.status === 'COMPLETED' && a.can.review)!;
    expect(visit, 'a finished visit that can be reviewed').toBeTruthy();
    const words = `Kind and careful (${Date.now().toString(36)})`;

    await signInMobile(page, PATIENT);
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto(`/patient/appointments/${visit.id}`);
    await byId(page, 'rate-2').click();
    await expect(byId(page, 'review-sheet')).toBeVisible();
    await byId(page, 'review-comment').fill(words);
    await shot(page, 'J03-write-review');
    await byId(page, 'review-send').click();
    await expect(byId(page, 'toast')).toBeVisible();
    await expect(byId(page, 'visit-review')).toContainText(words);

    const nurse = await browser.newPage();
    await signInMobile(nurse, NURSE);
    await byId(nurse, 'open-reviews').click();
    await nurse.getByRole('tab', { name: 'Negative' }).filter({ visible: true }).click();
    const mine = nurse.getByText(words).filter({ visible: true }).first();
    await expect(mine).toBeVisible();
    const nurseApi = await apiSession(NURSE, DEMO_PASSWORD);
    const listed = (await (await nurseApi.get('/v1/provider/me/reviews?filter=negative')).json()).reviews as { id: string; comment: string }[];
    const review = listed.find((r) => r.comment === words)!;
    expect(JSON.stringify(review)).not.toContain(visit.id);
    await byId(nurse, `report-${review.id}`).click();
    await byId(nurse, 'report-reason-OTHER').click();
    await expect(byId(nurse, 'toast')).toBeVisible();
    await nurse.close();

    const admin = await apiSession('admin.demo@demo.ghayarly.test', DEMO_PASSWORD);
    expect((await admin.post(`/v1/admin/ops/reviews/${review.id}/moderate`, { data: { hide: true } })).status()).toBe(422);
    expect((await admin.post(`/v1/admin/ops/reviews/${review.id}/moderate`, { data: { hide: true, note: 'E2E: checks the hide flow' } })).ok()).toBeTruthy();
    await page.reload();
    await expect(byId(page, 'visit-review')).toContainText('hid');
  });

  test('J4 — ads on the patient home stay below the health file and are always labelled', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'home-snapshot')).toBeVisible();
    const ads = byId(page, 'ads-PATIENT_HOME');
    await ads.scrollIntoViewIfNeeded();
    await expect(ads).toContainText('Ad');
    const [file, ad] = [await byId(page, 'home-snapshot').boundingBox(), await ads.boundingBox()];
    expect(ad!.y).toBeGreaterThan(file!.y + file!.height - 1);
    await byId(page, 'ad-next').click();
    await expect(ads).toContainText('TetraSol');
    await shot(page, 'J04-ads');
  });

  test('J5 — an address that leads nowhere says so and leads back home', async ({ page }) => {
    await page.goto('/no/such/page');
    await expect(byId(page, 'page-not-found')).toContainText('This page does not exist');
    await page.getByRole('button', { name: 'Go to the home page' }).click();
    await expect(byId(page, 'welcome-get-started')).toBeVisible();
  });
});
