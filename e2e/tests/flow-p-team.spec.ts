import { expect, test } from '@playwright/test';
import { apiSession, axe, byId, DEMO_PASSWORD, shot, signInMobile } from './helpers';

/** ADR 0041: the doctor and the nurse of one patient know of each other, and a year with us is worth something. */
const PATIENT = 'patient.demo@demo.ghayarly.test';
const DOCTOR = 'doctor.demo@demo.ghayarly.test';
type Visit = { id: string; status: string; patient: { id: string; displayName: string } };
type Team = { visible: boolean; nurse: { userId: string } | null; recommendation: { id: string; nurse: { userId: string } } | null };

/** The demo day's visits: the demo patient, who has a nurse, and their mother, who has none. */
async function demo() {
  const doctor = await apiSession(DOCTOR, DEMO_PASSWORD);
  const patient = await apiSession(PATIENT, DEMO_PASSWORD);
  const visits = ((await (await doctor.get('/v1/provider/me/appointments?scope=upcoming')).json()) as Visit[]).filter((v) => v.status === 'CONFIRMED');
  const mine = (await (await patient.get('/v1/patients')).json()) as { id: string; relationship: string }[];
  const of = (relationship: string) => {
    const id = mine.find((p) => p.relationship === relationship)?.id;
    return visits.find((v) => v.patient.id === id);
  };
  const team = async (id: string) => (await (await doctor.get(`/v1/patients/${id}/care-team`)).json()) as Team;
  return { doctor, patient, own: of('SELF'), mother: of('MOTHER'), team };
}

test.describe('Flow P — the patient’s team and the years with us', () => {
  test('P1 — a doctor sees the nurse of now with a number to call, until the patient says no', async ({ page }) => {
    const d = await demo();
    test.skip(!d.own || !(await d.team(d.own.patient.id)).nurse, 'needs the demo day');
    await signInMobile(page, DOCTOR);
    await page.goto(`/clinician/appointment/${d.own!.id}`);
    await expect(byId(page, 'colleague')).toContainText('Mariam Adel');
    await expect(byId(page, 'colleague')).toContainText('+2019');
    await expect(byId(page, 'colleague-call')).toBeVisible();
    await expect(byId(page, 'recommend-nurse')).toHaveCount(0);
    await shot(page, 'P01-colleague');
    await axe(page, 'colleague');
    try {
      expect((await d.patient.put(`/v1/patients/${d.own!.patient.id}/care-team/visibility`, { data: { visible: false } })).ok()).toBe(true);
      await page.reload();
      await expect(byId(page, 'colleague-none')).toContainText('turned off');
      await expect(byId(page, 'colleague')).toHaveCount(0);
    } finally {
      await d.patient.put(`/v1/patients/${d.own!.patient.id}/care-team/visibility`, { data: { visible: true } });
    }
  });

  test('P2 — without a nurse the doctor recommends one, and the patient decides', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const d = await demo();
    test.skip(!d.mother, 'needs the demo day');
    const id = d.mother!.patient.id;
    const before = (await d.team(id)).recommendation;
    if (before) await d.doctor.delete(`/v1/nurse-recommendations/${before.id}`);
    await signInMobile(page, DOCTOR);
    await page.goto(`/clinician/appointment/${d.mother!.id}`);
    await expect(byId(page, 'colleague-none')).toContainText('no nurse now');
    await byId(page, 'recommend-nurse').click();
    await expect(byId(page, 'recommend-send')).toBeDisabled();
    await byId(page, 'recommend-search').fill('Mariam');
    await expect(page.getByRole('radio')).toHaveCount(1);
    await page.getByRole('radio').first().click();
    await byId(page, 'recommend-note').fill('Comes to your home.');
    await shot(page, 'P02-recommend');
    await axe(page, 'recommend-nurse');
    await byId(page, 'recommend-send').click();
    await expect(byId(page, 'recommended')).toContainText('Mariam Adel');

    const theirs = await browser.newContext({ ...test.info().project.use });
    const home = await theirs.newPage();
    await signInMobile(home, PATIENT);
    await expect(byId(home, 'patient-board')).toBeVisible();
    // It is about the mother: the patient's own page says nothing of it.
    await expect(byId(home, 'recommended-nurse')).toHaveCount(0);
    await byId(home, 'profile-chip-MOTHER').click();
    await expect(byId(home, 'recommended-nurse')).toContainText('Comes to your home.');
    await shot(home, 'P03-recommended');
    await axe(home, 'recommended-nurse');
    await byId(home, 'recommended-open').click();
    await expect(byId(home, 'provider-name')).toHaveText('Mariam Adel');
    await home.goBack();
    await byId(home, 'recommended-close').click();
    await expect(byId(home, 'recommended-nurse')).toHaveCount(0);
    await theirs.close();
    expect((await d.team(id)).recommendation).toBe(null);
    if (before) await d.doctor.post(`/v1/patients/${id}/nurse-recommendation`, { data: { nurseUserId: before.nurse.userId, note: 'تأتي إلى البيت، ومعتادة على غيار القدم السكري.' } });
  });

  test('P3 — a patient’s team page, the news of a year with us, and what it opens', async ({ page }) => {
    const d = await demo();
    const m = (await (await d.patient.get('/v1/me/membership')).json()) as { years: number; offers: { open: boolean }[] };
    test.skip(!m.years, 'needs the demo day');
    await signInMobile(page, PATIENT);
    await byId(page, 'year-news-open').click();
    await expect(byId(page, 'year-badge')).toBeVisible();
    await expect(page.getByTestId('member-offer')).toHaveCount(m.offers.length);
    await shot(page, 'P04-year');
    await axe(page, 'membership');
    await page.goto('/patient');
    await byId(page, 'year-news-close').click();
    await page.reload();
    await expect(byId(page, 'patient-board')).toBeVisible();
    await expect(byId(page, 'year-news')).toHaveCount(0);
    await page.goto('/patient/shares');
    await expect(byId(page, 'my-team')).toContainText('Mariam Adel');
    // Numbers are for colleagues only.
    await expect(byId(page, 'my-team')).not.toContainText('+20');
    await expect(byId(page, 'team-visible')).toBeChecked();
    await axe(page, 'my-team');
    // The doctor's own page says how long they have been here.
    const { user } = (await (await d.doctor.get('/v1/me')).json()) as { user: { id: string } };
    await page.goto(`/patient/provider/${user.id}`);
    await expect(byId(page, 'years-with-us')).toBeVisible();
  });

  test('P4 — a doctor’s years of experience have grown by the year with us', async ({ page }) => {
    const doctor = await apiSession(DOCTOR, DEMO_PASSWORD);
    const m = (await (await doctor.get('/v1/me/membership')).json()) as { years: number; experience: { said: number; now: number } };
    test.skip(!m.years, 'needs the demo day');
    expect(m.experience.now).toBe(m.experience.said + m.years);
    await signInMobile(page, DOCTOR);
    await byId(page, 'tab-me').click();
    await byId(page, 'open-membership').click();
    await expect(byId(page, 'member-experience')).toContainText(String(m.experience.now));
    await expect(byId(page, 'member-badge')).toBeVisible();
    await axe(page, 'membership-doctor');
  });
});
