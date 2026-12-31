import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiSession, DEMO_PASSWORD, grantConsentsApi, joinAsClinician, sendApplication, shot, submitSignIn, unique } from './helpers';

/** Runs in a page of its own: the pictures are drawn in a browser. */
async function createSubmission(page: Page, admin: APIRequestContext, type: 'DOCTOR' | 'NURSE', nameEn: string, stamp: string) {
  const api = await apiSession(unique(`flow-e-${type.toLowerCase()}`), 'E2e-Password-2026', { signUp: true, name: nameEn });
  // Terms + Privacy first: the API refuses other writes until they are accepted.
  await grantConsentsApi(api);
  await joinAsClinician(api, admin, type, nameEn);
  const number = await sendApplication(api, page, type, stamp);
  const me = await (await api.get('/v1/me')).json();
  return { api, userId: me.user.id as string, number };
}

/**
 * Flow E — Admin: Sign in → Provider Verification Queue → Review Credential Submission →
 * Approve / Reject according to the authorized workflow (credentials first, reasons required).
 */
test('Flow E — admin reviews credentials and decides', async ({ page }) => {
  const stamp = Date.now().toString(36).toUpperCase();
  const adminApi = await apiSession('admin.demo@demo.ghayarly.test', DEMO_PASSWORD);
  const doctor = await createSubmission(page, adminApi, 'DOCTOR', `Dr. Review ${stamp}`, stamp);
  const nurse = await createSubmission(page, adminApi, 'NURSE', `Nurse Review ${stamp}`, stamp);
  await adminApi.dispose();

  await page.goto('/login');
  await page.getByTestId('admin-email').fill('admin.demo@demo.ghayarly.test');
  await page.getByTestId('admin-password').fill(DEMO_PASSWORD);
  await shot(page, 'E01-admin-login');
  await submitSignIn(page, 'admin-submit');
  await expect(page.getByTestId('stat-open')).toBeVisible();
  await expect(page.getByTestId('mfa-warning')).toBeVisible(); // MFA not enrolled → visible warning (enforced in production)
  await shot(page, 'E02-admin-overview');

  await page.getByTestId('nav-verification').click();
  await expect(page.getByTestId('queue-table')).toBeVisible();
  await expect(page.getByTestId(`queue-row-${doctor.userId}`)).toBeVisible();
  await shot(page, 'E03-verification-queue');

  // ---- Approve the doctor: all required credentials must be verified first.
  await page.getByTestId(`queue-row-${doctor.userId}`).click();
  await expect(page.getByTestId('submission')).toBeVisible();
  await expect(page.getByTestId('cred-MEDICAL_LICENSE')).toContainText('E2E-MEDICAL_LICENSE');
  // Every picture is on the page and opens large; the number to compare with the picture is beside it.
  // The five papers, and the photo patients will see, next to the selfie.
  await expect(page.getByTestId('paper-picture')).toHaveCount(6);
  await expect(page.getByTestId('profile-photo')).toBeVisible();
  await expect(page.getByTestId('selfie-number')).toHaveText(doctor.number);
  await expect(page.getByTestId('came-with')).toContainText('E2E Synthetic Hospital');
  await expect.poll(() => page.getByTestId('paper-picture').locator('img').evaluateAll((list) => list.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await page.getByTestId('paper-picture').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  // The computer's checks advise; the AI look says plainly that it is not switched on.
  await expect(page.getByTestId('check-SAME_PICTURE')).toHaveAttribute('data-level', 'OK');
  await expect(page.getByTestId('check-NATIONAL_ID')).toHaveAttribute('data-level', 'LOOK');
  await expect(page.getByTestId('ai-off')).toBeVisible();
  await expect(page.getByTestId('ai-start')).toHaveCount(0);
  await page.getByTestId('decision-START_REVIEW').click();
  await expect(page.getByTestId('status-badge').first()).toHaveText('Under clinical review');
  await expect(page.getByTestId('missing-credentials')).toBeVisible();
  await page.getByTestId('decision-APPROVE').click();
  await expect(page.getByTestId('decision-error')).toContainText('REQUIRED_CREDENTIALS_NOT_APPROVED');
  await shot(page, 'E04-approval-blocked');
  for (const kind of ['NATIONAL_ID', 'MEDICAL_LICENSE', 'MEDICAL_DEGREE']) {
    if (kind === 'MEDICAL_LICENSE') {
      // A licence is approved only after its number was looked up, and where.
      await expect(page.getByTestId(`approve-cred-${kind}`)).toBeDisabled();
      await page.getByTestId('register-source').selectOption('SYNDICATE');
      await page.getByTestId('register-note').fill('E2E: name and status match');
    }
    await page.getByTestId(`approve-cred-${kind}`).click();
    await expect(page.getByTestId(`cred-${kind}`)).toContainText('Verified');
  }
  await expect(page.getByTestId('missing-credentials')).toBeHidden();
  await page.getByTestId('decision-APPROVE').click();
  await expect(page.getByTestId('status-badge').first()).toHaveText('Verified');
  await expect(page.getByTestId('history')).toContainText('Verified');
  await shot(page, 'E05-doctor-approved');

  // The approved doctor is now discoverable by patients; the licence number is not exposed.
  const patient = await apiSession('patient.demo@demo.ghayarly.test', DEMO_PASSWORD);
  const detail = await patient.get(`/v1/providers/${doctor.userId}`);
  expect(detail.ok()).toBeTruthy();
  expect(await detail.text()).not.toContain('E2E-MEDICAL_LICENSE');
  await patient.dispose();

  // ---- Reject the nurse: a written reason is mandatory.
  await page.goto(`/verification/${encodeURIComponent(nurse.userId)}`);
  await expect(page.getByTestId('submission')).toBeVisible();
  await expect(page.getByTestId('decision-REJECT')).toBeDisabled();
  await page.getByTestId('decision-reason').fill('Nursing licence number could not be matched with the issuing authority.');
  await page.getByTestId('decision-REJECT').click();
  await expect(page.getByTestId('status-badge').first()).toHaveText('Not approved');
  await shot(page, 'E06-nurse-rejected');

  // The provider sees the decision and the reviewer's note.
  const nurseMe = await (await nurse.api.get('/v1/provider/me')).json();
  expect(nurseMe.profile.verificationStatus).toBe('REJECTED');
  expect(nurseMe.profile.verificationNote).toContain('could not be matched');

  // Every decision is in the audit log.
  await page.getByTestId('nav-audit').click();
  await expect(page.getByTestId('audit-table')).toContainText('provider.verification.approved');
  await expect(page.getByTestId('audit-table')).toContainText('provider.verification.rejected');
  await shot(page, 'E07-audit-log');

  await doctor.api.dispose();
  await nurse.api.dispose();
});

/** The code that lets a doctor or a nurse start: made here, shown once, and cancelled here. */
test('Flow E — the owner makes an invite code, sees who used it and cancels one', async ({ page }) => {
  const stamp = Date.now().toString(36).toUpperCase();
  await page.goto('/login');
  await page.getByTestId('admin-email').fill('admin.demo@demo.ghayarly.test');
  await page.getByTestId('admin-password').fill(DEMO_PASSWORD);
  await submitSignIn(page, 'admin-submit');
  await page.getByTestId('nav-invites').click();
  const make = async (place: string) => {
    await page.getByTestId('invite-new').click();
    await page.getByTestId('invite-place').fill(place);
    await page.getByTestId('invite-make').click();
    const code = (await page.getByTestId('invite-code').textContent())!;
    expect(code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    await shot(page, 'E08-invite-code');
    await page.getByTestId('invite-done').click();
    await expect(page.getByTestId('invite-code')).toHaveCount(0);
    return code;
  };
  const code = await make(`Hospital ${stamp}`);
  const person = await apiSession(unique('flow-e-invited'), 'E2e-Password-2026', { signUp: true, name: `Invited ${stamp}` });
  await grantConsentsApi(person);
  expect((await person.post('/v1/me/roles', { data: { role: 'DOCTOR' } })).status()).toBe(422);
  expect((await person.post('/v1/me/roles', { data: { role: 'NURSE', code } })).ok()).toBeFalsy();
  expect((await person.post('/v1/me/roles', { data: { role: 'DOCTOR', code } })).ok()).toBeTruthy();
  await page.reload();
  const used = page.getByTestId('invite-row').filter({ hasText: `Hospital ${stamp}` });
  await expect(used.getByTestId('invite-state')).toHaveText('Used up');
  await expect(used).toContainText(`Invited ${stamp}`);
  // The list never shows a code again.
  await expect(page.getByTestId('invites-table')).not.toContainText(code);

  const second = await make(`Clinic ${stamp}`);
  const row = page.getByTestId('invite-row').filter({ hasText: `Clinic ${stamp}` });
  await row.getByTestId('invite-revoke').click();
  await row.getByTestId('invite-revoke-yes').click();
  await expect(row.getByTestId('invite-state')).toHaveText('Cancelled');
  const other = await apiSession(unique('flow-e-late'), 'E2e-Password-2026', { signUp: true, name: 'Late' });
  await grantConsentsApi(other);
  expect((await other.post('/v1/me/roles', { data: { role: 'DOCTOR', code: second } })).ok()).toBeFalsy();
  await shot(page, 'E09-invites');
  await person.dispose();
  await other.dispose();
});
