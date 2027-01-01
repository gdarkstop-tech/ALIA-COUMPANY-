import { expect, test, type Page } from '@playwright/test';
import { apiSession, byId, DEMO_PASSWORD, shot, signInMobile } from './helpers';

const PATIENT = 'patient.demo@demo.ghayarly.test';
const DOCTOR = 'doctor.demo@demo.ghayarly.test';
const NURSE = 'nurse.demo@demo.ghayarly.test';
type Api = Awaited<ReturnType<typeof apiSession>>;

/**
 * Flow I — clinic appointment and nurse home visit, from request to outcome. The company switches
 * (off by default) are turned on for this run through the administrator API and restored afterwards.
 */
test.describe('Flow I — appointments and home visits', () => {
  let admin: Api;
  let doctor: Api;
  let nurse: Api;
  const wasActive: Record<string, boolean> = {};
  const wasOn: Record<string, boolean> = {};
  const ids: Record<string, string> = {};
  const set = async (key: string, enabled: boolean) => {
    const r = await admin.patch(`/v1/admin/features/${key}`, { data: { enabled, evidenceRef: 'AUTOMATED TEST ONLY — not an approval' } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };
  const region = async (governorate: string, active: boolean) => {
    const r = await admin.put(`/v1/admin/ops/home-care-regions/${governorate}`, { data: { active } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };

  test.beforeAll(async () => {
    admin = await apiSession('admin.demo@demo.ghayarly.test', DEMO_PASSWORD);
    doctor = await apiSession(DOCTOR, DEMO_PASSWORD);
    nurse = await apiSession(NURSE, DEMO_PASSWORD);
    const flags = (await (await admin.get('/v1/admin/features')).json()) as { key: string; enabled: boolean }[];
    for (const key of ['care.clinic_booking', 'care.home_visit_booking']) {
      wasOn[key] = flags.find((f) => f.key === key)!.enabled;
      await set(key, true);
    }
    const regions = (await (await admin.get('/v1/admin/ops/home-care-regions')).json()) as { governorate: string; active: boolean }[];
    for (const g of ['CAIRO', 'GIZA']) {
      wasActive[g] = regions.find((r) => r.governorate === g)!.active;
      await region(g, true);
    }
    const slots = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 9 * 60, endMinute: 18 * 60 }));
    for (const [who, api] of [['doctor', doctor], ['nurse', nurse]] as const) {
      const hours = await api.put('/v1/provider/me/working-hours', { data: { slots } });
      expect(hours.ok(), await hours.text()).toBeTruthy();
      ids[who] = (await (await api.get('/v1/me')).json()).user.id;
    }
    const offer = await doctor.put('/v1/provider/me/offerings', { data: { offerings: [{ kind: 'DOCTOR_CLINIC', durationMinutes: 30, pricePiasters: 45000, clinicAddressEn: '5 Example St, Nasr City', clinicAddressAr: '٥ شارع تجريبي، مدينة نصر' }] } });
    expect(offer.ok(), await offer.text()).toBeTruthy();
  });

  test.afterAll(async () => {
    for (const [g, active] of Object.entries(wasActive)) await region(g, active);
    for (const [key, on] of Object.entries(wasOn)) await set(key, on);
  });

  const pickLastSlot = async (page: Page) => {
    await expect(byId(page, 'booking-slot-0')).toBeVisible();
    // A later day keeps the booking outside the short-notice rules at any time of day.
    await page.locator('[data-testid^="booking-cal-d-"]:not([aria-disabled="true"]):not([disabled])').filter({ visible: true }).nth(3).click();
    await byId(page, 'booking-slot-1').click();
  };
  const appointmentId = (page: Page) => page.url().match(/appointments\/([0-9a-f-]{36})/)![1]!;

  test('I1 — the patient requests a clinic visit, the doctor accepts, the patient cancels', async ({ page, browser }) => {
    test.setTimeout(240_000);
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto(`/patient/provider/${ids.doctor}`);
    await byId(page, 'book-now').click();
    await expect(byId(page, 'booking-screen')).toBeVisible();
    await expect(byId(page, 'booking-not-emergency')).toBeVisible();
    const option = byId(page, 'booking-option-DOCTOR_CLINIC');
    await option.click();
    // The doctor's fee, or with the 5 % of the free plan (whole pounds) where the demo has service fees.
    await expect(byId(page, 'booking-price')).toHaveText(/^(450|473) EGP$/);
    await pickLastSlot(page);
    await shot(page, 'I01-booking');
    await byId(page, 'booking-submit').click();
    await expect(byId(page, 'appointment-screen')).toBeVisible();
    // A request is never shown as a confirmed appointment.
    await expect(byId(page, 'appointment-status')).not.toContainText('Confirmed');
    await expect(byId(page, 'appointment-pay')).toBeHidden();
    await shot(page, 'I02-requested');
    const id = appointmentId(page);

    const clinician = await browser.newPage();
    await signInMobile(clinician, DOCTOR);
    await expect(byId(clinician, 'clinician-dashboard')).toBeVisible();
    await clinician.goto(`/clinician/appointment/${id}`);
    await byId(clinician, 'appointment-accept').click();
    // Accepted is not yet confirmed: the payment is still missing.
    await expect(byId(clinician, 'appointment-status')).toHaveText('Accepted, not paid yet');
    await shot(clinician, 'I03-doctor-accepted');

    await page.reload();
    await expect(byId(page, 'appointment-status')).toHaveText('Accepted, not paid yet');
    // Card only, and only after the doctor accepted (ADR 0036). Until then the doctor sees that it is not paid.
    await expect(byId(clinician, 'appointment-pay-notice')).toContainText('Waiting for the card payment');
    await expect(byId(page, 'appointment-pay-notice')).toBeVisible();
    await byId(page, 'appointment-pay').click();
    await byId(page, 'test-card-pay').click();
    await expect(byId(page, 'appointment-pay-notice')).toHaveCount(0);
    await expect(byId(page, 'appointment-status')).toHaveText('Confirmed');
    await expect(page.getByText('Paid by card').filter({ visible: true }).first()).toBeVisible();
    await shot(page, 'I03-paid');
    await clinician.reload();
    await expect(byId(clinician, 'appointment-status')).toContainText('Confirmed');
    await expect(byId(clinician, 'appointment-pay-notice')).toHaveCount(0);
    await byId(page, 'appointment-cancel').click();
    await byId(page, 'appointment-sheet-confirm').click();
    await expect(byId(page, 'appointment-status')).toContainText('Cancelled');
    await clinician.reload();
    await expect(byId(clinician, 'appointment-status')).toContainText('Cancelled');
    await expect(byId(clinician, 'appointment-accept')).toBeHidden();
    await clinician.close();
    // Cancelled after paying: the whole amount goes back by itself.
    await expect(async () => {
      await page.reload();
      await expect(page.getByText('The full amount was sent back to the card').filter({ visible: true }).first()).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 90_000 });
  });

  test('I2 — a nurse home visit: address and area checked, the nurse may decline with a reason', async ({ page, browser }) => {
    test.setTimeout(240_000);
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto(`/patient/book/${ids.nurse}`);
    await expect(byId(page, 'booking-screen')).toBeVisible();
    await byId(page, 'booking-option-NURSE_HOME_VISIT').click();
    await pickLastSlot(page);
    await byId(page, 'booking-street').fill('');
    await byId(page, 'booking-submit').click();
    await expect(byId(page, 'booking-error')).toBeVisible();
    const address = async (governorate: string, city: string) => {
      await byId(page, 'booking-governorate').click();
      await byId(page, `booking-governorate-option-${governorate}`).click();
      await byId(page, 'booking-city').fill(city);
    };
    await byId(page, 'booking-street').fill('12 Example Street, building 4, floor 3');
    await byId(page, 'booking-phone').fill('01012345678');
    // The demo nurse serves Dokki only. The refusal is in view beside the button and the chosen time is kept.
    await address('CAIRO', 'Nasr City');
    await byId(page, 'booking-submit').click();
    await expect(byId(page, 'booking-error')).toContainText('does not visit that area');
    await expect(byId(page, 'booking-error')).toBeInViewport();
    await expect(byId(page, 'booking-submit')).toBeEnabled();
    await shot(page, 'I04-area-not-served');
    await address('GIZA', 'Dokki');
    if (await byId(page, 'booking-attest').isVisible()) await byId(page, 'booking-attest').click();
    await byId(page, 'booking-submit').click();
    await expect(byId(page, 'appointment-screen')).toBeVisible();
    await shot(page, 'I05-home-visit-requested');
    const id = appointmentId(page);

    const clinician = await browser.newPage();
    await signInMobile(clinician, NURSE);
    await expect(byId(clinician, 'clinician-dashboard')).toBeVisible();
    await clinician.goto(`/clinician/appointment/${id}`);
    await byId(clinician, 'appointment-decline').click();
    await byId(clinician, 'appointment-sheet-confirm').click();
    await expect(byId(clinician, 'appointment-sheet')).toBeVisible();
    await byId(clinician, 'appointment-reason').fill('Not available that day');
    await byId(clinician, 'appointment-sheet-confirm').click();
    await expect(byId(clinician, 'appointment-status')).toContainText('Declined');
    await clinician.close();
    // The patient sees the reason; nobody else was assigned in their place.
    await page.reload();
    await expect(byId(page, 'appointment-status')).toContainText('Declined');
    await expect(page.getByText('Not available that day').filter({ visible: true }).first()).toBeVisible();
  });

  test('I3 — the calendar shows a full day in red that cannot be chosen, and sharing covers only the chosen days', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const calendar = (await (await doctor.get(`/v1/providers/${ids.doctor}/calendar?kind=DOCTOR_CLINIC&offeringId=${(await (await doctor.get('/v1/provider/me/offerings')).json())[0].id}`)).json()) as { days: { day: string; state: string }[] };
    const full = calendar.days.find((d) => d.state === 'FULL');
    test.skip(!full, 'the demo day adds a fully booked day; this database has none');
    await signInMobile(page, PATIENT);
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto(`/patient/book/${ids.doctor}`);
    await expect(byId(page, 'booking-slot-0')).toBeVisible();
    const shown = (await page.locator('[data-testid^="booking-cal-d-"]').first().getAttribute('data-testid'))!.slice(-10, -3);
    if (full!.day.slice(0, 7) !== shown) await byId(page, 'booking-cal-next').click();
    await expect(byId(page, `booking-cal-d-${full!.day}`)).toBeDisabled();
    await shot(page, 'I06-full-day');

    await page.goto(`/patient/provider/${ids.doctor}`);
    await byId(page, 'share-record').click();
    await byId(page, 'share-profile-SELF').click();
    await byId(page, 'share-some-days').click();
    await expect(byId(page, 'share-confirm')).toBeDisabled();
    await byId(page, 'share-cal-before').click();
    await page.getByTestId(/^share-cal-d-.*-20$/).click();
    await page.getByTestId(/^share-cal-d-.*-12$/).click();
    await shot(page, 'I07-share-days');
    await byId(page, 'share-confirm').click();
    await expect(byId(page, 'share-sheet')).toHaveCount(0);
    await page.goto('/patient/shares');
    await expect(byId(page, 'shares')).toContainText('Chosen days');

    const clinician = await browser.newPage();
    await signInMobile(clinician, DOCTOR);
    await byId(clinician, 'open-shared-records').click();
    await expect(clinician.getByText('Chosen days').filter({ visible: true }).first()).toBeVisible();
    await clinician.close();
  });
});
