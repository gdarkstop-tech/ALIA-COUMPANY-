import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiSession, DEMO_PASSWORD, shot, submitSignIn } from './helpers';

const ADMIN = 'admin.demo@demo.ghayarly.test';
const PATIENT = 'patient.demo@demo.ghayarly.test';

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByTestId('admin-email').fill(email);
  await page.getByTestId('admin-password').fill(DEMO_PASSWORD);
  await submitSignIn(page, 'admin-submit');
}
async function axe(page: Page) {
  await page.waitForTimeout(500);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

/** Flow E-D — ads (ADR 0030) and reported reviews (ADR 0028) in the console. */
test.describe.serial('Flow E-D — ads and reported reviews', () => {
  test('ED1 — an ad is written, approved, seen by the patient, changed, paused and deleted', async ({ page }) => {
    test.setTimeout(120_000);
    const patient = await apiSession(PATIENT, DEMO_PASSWORD);
    const title = `E2E ad ${Date.now().toString(36)}`;
    const seen = async () => ((await (await patient.get('/v1/promotions?placement=CARE')).json()) as { titleEn: string }[]).some((p) => p.titleEn === title);
    await login(page, ADMIN);
    await page.getByTestId('nav-ads').click();
    await expect(page.getByTestId('ads-table')).toBeVisible();
    await page.getByTestId('ad-new').click();
    await page.getByTestId('ad-placement').selectOption('CARE');
    await page.getByTestId('ad-target').selectOption('NURSES');
    await page.getByTestId('ad-titleAr').fill('إعلان للاختبار');
    await page.getByTestId('ad-titleEn').fill(title);
    await page.getByTestId('ad-bodyAr').fill('جملة للاختبار فقط.');
    await page.getByTestId('ad-bodyEn').fill('A sentence for the test only.');
    await page.getByTestId('ad-priority').fill('100');
    await axe(page);
    await shot(page, 'ED1-ad-form');
    await page.getByTestId('ad-save').click();
    const row = page.getByTestId('ad-row').filter({ hasText: title });
    await expect(row.getByTestId('ad-state')).toContainText('Waiting for approval');
    expect(await seen()).toBe(false);
    await row.getByTestId('ad-approve').click();
    await expect(row.getByTestId('ad-state')).toContainText('Shown now');
    expect(await seen()).toBe(true);

    await row.getByTestId('ad-edit').click();
    await page.getByTestId('ad-bodyEn').fill('Different words, not approved yet.');
    await page.getByTestId('ad-save').click();
    await expect(row.getByTestId('ad-state')).toContainText('Waiting for approval');
    expect(await seen()).toBe(false);
    await row.getByTestId('ad-approve').click();
    await expect(row.getByTestId('ad-state')).toContainText('Shown now');
    await row.getByTestId('ad-pause').click();
    await expect(row.getByTestId('ad-state')).toContainText('Paused');
    expect(await seen()).toBe(false);
    await axe(page);
    await shot(page, 'ED1-ads');
    await row.getByTestId('ad-delete').click();
    await row.getByTestId('ad-delete-confirm').click();
    await expect(row).toHaveCount(0);
  });

  test('ED2 — a reported review is kept; hiding one needs a reason', async ({ page }) => {
    const doctor = await apiSession('doctor.demo@demo.ghayarly.test', DEMO_PASSWORD);
    const reviews = (await (await doctor.get('/v1/provider/me/reviews')).json()).reviews as { id: string; canReport: boolean; comment: string | null }[];
    const target = reviews.find((r) => r.canReport && r.comment)!;
    expect((await doctor.post(`/v1/provider/me/reviews/${target.id}/report`, { data: { reason: 'OTHER' } })).ok()).toBeTruthy();
    await login(page, ADMIN);
    await page.getByTestId('nav-ops').click();
    await page.getByTestId('ops-tab-reviews').click();
    const row = page.getByTestId('ops-review-row').filter({ hasText: target.comment! });
    await expect(row).toBeVisible();
    await axe(page);
    await shot(page, 'ED2-reviews');
    await row.getByTestId('ops-review-hide').click();
    await page.getByTestId('ops-review-hide-form-confirm').click();
    await expect(page.getByTestId('ops-review-hide-form')).toContainText(/reason/i);
    await page.getByTestId('ops-review-hide-form').getByRole('button', { name: 'Close' }).click();
    await row.getByTestId('ops-review-keep').click();
    await expect(row).toHaveCount(0);
    const after = (await (await doctor.get('/v1/provider/me/reviews')).json()).reviews as { id: string; report: { state: string } | null }[];
    expect(after.find((r) => r.id === target.id)!.report!.state).toBe('KEPT');
  });
});
