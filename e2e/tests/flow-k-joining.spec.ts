import { expect, test, type Page } from '@playwright/test';
import { apiSession, byId, DEMO_PASSWORD, grantConsentsApi, inviteCode, shot, signInMobile, syntheticJpeg, unique } from './helpers';

const PASSWORD = 'E2e-Password-2026';

/** Chooses a synthetic picture in the file window that `testId` opens. */
async function choose(page: Page, testId: string, hue: number) {
  const buffer = await syntheticJpeg(page, hue);
  const chooser = page.waitForEvent('filechooser');
  await byId(page, testId).click();
  await (await chooser).setFiles({ name: 'paper.jpg', mimeType: 'image/jpeg', buffer });
}

/**
 * Flow K — nobody becomes a doctor by choosing "doctor": a code first, then the papers and a picture of the person,
 * then a decision. Until it is made, no address of the clinician's side opens.
 */
test('Flow K — joining as a doctor: code, papers, waiting, approval', async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now().toString(36).toUpperCase();
  const hue = Date.now() % 100_000;
  const email = unique('flow-k');
  const admin = await apiSession('admin.demo@demo.ghayarly.test', DEMO_PASSWORD);
  const person = await apiSession(email, PASSWORD, { signUp: true, name: `Dr. Join ${stamp}` });
  await grantConsentsApi(person);

  await signInMobile(page, email, PASSWORD);
  await expect(byId(page, 'role-screen')).toBeVisible();
  await byId(page, 'role-DOCTOR').click();
  await expect(byId(page, 'code-screen')).toBeVisible();
  await shot(page, 'K01-code');

  // No code, a wrong one, and one for the other profession: three answers, and still no doctor.
  await byId(page, 'code-submit').click();
  await expect(byId(page, 'code-screen')).toContainText('This field is required');
  await byId(page, 'invite-code').fill('ABCD-2345');
  await byId(page, 'code-submit').click();
  await expect(byId(page, 'code-screen')).toContainText('This code does not work');
  await byId(page, 'invite-code').fill(await inviteCode(admin, 'NURSE'));
  await byId(page, 'code-submit').click();
  await expect(byId(page, 'code-screen')).toContainText('for the other profession');
  expect((await (await person.get('/v1/me')).json()).roles).toEqual([]);

  // Typed the way people type: small letters, a space instead of the dash.
  await byId(page, 'invite-code').fill((await inviteCode(admin, 'DOCTOR')).toLowerCase().replace('-', ' '));
  await byId(page, 'code-submit').click();
  await byId(page, 'prov-name-ar').fill('د. انضمام');
  await byId(page, 'prov-name-en').fill(`Dr. Join ${stamp}`);
  await byId(page, 'prov-specialty').click();
  await page.getByText('Dermatology', { exact: true }).last().click();
  await byId(page, 'prov-years').fill('8');
  await byId(page, 'prov-governorate').click();
  await page.getByText('Giza', { exact: true }).last().click();
  await byId(page, 'prov-city').fill('Dokki');
  await byId(page, 'prov-save').click();

  await expect(byId(page, 'verification-status')).toHaveText('Complete your papers');
  await expect(byId(page, 'submit-verification')).toBeDisabled();
  await shot(page, 'K02-application');
  for (const address of ['/', '/clinician', '/clinician/patients', '/clinician/availability']) {
    await page.goto(address);
    await expect(byId(page, 'verification-screen')).toBeVisible();
  }
  expect((await person.get('/v1/provider/me/appointments')).status()).toBe(403);

  // The papers, each with its picture.
  await byId(page, 'credential-NATIONAL_ID').click();
  await byId(page, 'credential-identifier').fill('28505050101234');
  await byId(page, 'credential-issuer').fill('E2E Civil Registry');
  await byId(page, 'credential-save').click();
  await expect(byId(page, 'paper-error')).toContainText('Add the picture');
  await choose(page, 'picture-FRONT', hue);
  await choose(page, 'picture-BACK', hue + 40);
  await shot(page, 'K03-paper');
  await byId(page, 'credential-save').click();
  await expect(byId(page, 'credential-NATIONAL_ID')).toContainText('Ready');
  for (const [i, kind] of ['MEDICAL_LICENSE', 'MEDICAL_DEGREE'].entries()) {
    await byId(page, `credential-${kind}`).click();
    await byId(page, 'credential-identifier').fill(`K-${kind}-${stamp}`);
    await byId(page, 'credential-issuer').fill('E2E Synthetic Authority');
    if (kind === 'MEDICAL_LICENSE') await byId(page, 'credential-expires').fill('2031-01-01');
    await choose(page, 'picture-FRONT', hue + 80 + i * 40);
    await byId(page, 'credential-save').click();
    await expect(byId(page, `credential-${kind}`)).toContainText('Ready');
  }

  // The picture patients see: asked for like a paper.
  await expect(byId(page, 'open-photo')).toContainText('Add a clear picture of your face');
  await byId(page, 'open-photo').click();
  await choose(page, 'photo-pick', hue + 160);
  await expect(byId(page, 'open-photo')).toContainText('Ready');
  await expect(byId(page, 'submit-verification')).toBeDisabled();

  // The person with the number, then the declaration.
  await byId(page, 'open-selfie').click();
  await expect(byId(page, 'selfie-number')).toHaveText(/^\d{4}$/);
  await choose(page, 'picture-SELFIE', hue + 200);
  await shot(page, 'K04-selfie');
  await byId(page, 'selfie-save').click();
  await expect(byId(page, 'open-selfie')).toContainText('Ready');
  await expect(byId(page, 'submit-verification')).toBeDisabled();
  await byId(page, 'application-declaration').click();
  await byId(page, 'submit-verification').click();
  await expect(byId(page, 'verification-status')).toHaveText('Your application is with us');
  await shot(page, 'K05-waiting');

  // It can be taken back until someone starts looking at it.
  await byId(page, 'application-withdraw').click();
  await byId(page, 'withdraw-confirm').click();
  await expect(byId(page, 'verification-status')).toHaveText('Complete your papers');
  await byId(page, 'application-declaration').click();
  await byId(page, 'submit-verification').click();
  await expect(byId(page, 'verification-status')).toHaveText('Your application is with us');

  // The decision is made by the owner; then, and only then, the work side opens.
  const userId = (await (await person.get('/v1/me')).json()).user.id as string;
  const detail = await (await admin.get(`/v1/admin/providers/${encodeURIComponent(userId)}`)).json();
  for (const c of detail.credentials as { id: string; kind: string; files: { id: string }[] }[]) {
    const ok = await admin.post(`/v1/admin/credentials/${c.id}/decision`, { data: { status: 'APPROVED', filesSeen: c.files.map((f) => f.id), ...(c.kind === 'MEDICAL_LICENSE' ? { registerSource: 'SYNDICATE', registerNote: 'E2E' } : {}) } });
    expect(ok.ok(), await ok.text()).toBeTruthy();
  }
  const decided = await admin.post(`/v1/admin/providers/${encodeURIComponent(userId)}/decision`, { data: { decision: 'APPROVE' } });
  expect(decided.ok(), await decided.text()).toBeTruthy();
  await page.goto('/');
  await expect(byId(page, 'clinician-dashboard')).toBeVisible();
  await shot(page, 'K06-approved');
  // It can be changed, not taken away.
  await page.goto('/clinician/me');
  await byId(page, 'edit-photo').click();
  await expect(byId(page, 'photo-pick')).toBeVisible();
  await expect(byId(page, 'photo-remove')).toHaveCount(0);

  // One profession for one account: the nurse's door is not there.
  await page.goto('/onboarding/role');
  await expect(byId(page, 'role-PATIENT')).toBeVisible();
  await expect(byId(page, 'role-NURSE')).toHaveCount(0);
  await admin.dispose();
  await person.dispose();
});
