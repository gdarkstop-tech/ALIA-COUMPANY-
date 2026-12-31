import { expect, test, type Page } from '@playwright/test';
import { API_URL, byId, shot, signInMobile } from './helpers';

/**
 * Flow L — movement and waiting (automated browser, not a phone).
 * What moves must come to rest and leave the page as it is without movement; one switch stops all of it, and the
 * phone's own setting always wins. A page that takes long shows its shape instead of an empty space.
 */
const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

/** What is moving, by name; only the slow fade of the two waiting signs (tornado, page shape) stays when movement is off. */
const movingBesidesWaiting = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => (a.effect as KeyframeEffect).target)
      .filter((el) => !el?.closest('[data-testid="brand-loader"], [data-testid="loading-screen"]'))
      .map((el) => `${el?.closest('[data-testid]')?.getAttribute('data-testid')}: ${el?.outerHTML.slice(0, 160)}`),
  );

/** Holds back the answers whose address matches until it is released. */
async function hold(page: Page, matches: RegExp) {
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  await page.route(`${API_URL}/v1/**`, async (route) => {
    if (matches.test(route.request().url())) await gate;
    await route.continue().catch(() => {});
  });
  return open;
}

test.describe('Flow L — movement and waiting', () => {
  test('L1 — My Health moves, comes to rest, and the switch stops everything and is remembered', async ({ page }) => {
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto('/patient/health');
    await expect(byId(page, 'blood-type')).toHaveText(/O\+/);
    expect(await running(page)).toBeGreaterThan(0);
    // Nothing turns forever on a page that is ready.
    await expect.poll(() => running(page), { timeout: 15_000 }).toBe(0);
    await shot(page, 'L01-health-at-rest');
    await byId(page, 'blood-drop').click();
    expect(await running(page)).toBeGreaterThan(0);
    await expect(byId(page, 'health-section-MEDICATION')).toBeVisible();

    const motion = byId(page, 'motion-switch');
    await motion.scrollIntoViewIfNeeded();
    await motion.click();
    await expect.poll(() => running(page)).toBe(0);
    await page.reload();
    await expect(byId(page, 'blood-type')).toHaveText(/O\+/);
    expect(await movingBesidesWaiting(page)).toEqual([]);
    await byId(page, 'health-section-SURGERY').scrollIntoViewIfNeeded();
    expect(await movingBesidesWaiting(page)).toEqual([]);
    await expect.poll(() => running(page)).toBe(0);

    // The same switch stands in the account, and turns it on again.
    await page.goto('/patient/me');
    await byId(page, 'motion-switch').scrollIntoViewIfNeeded();
    await byId(page, 'motion-switch').click();
    await page.goto('/patient/health');
    await expect(byId(page, 'blood-type')).toBeVisible();
    expect(await running(page)).toBeGreaterThan(0);
  });

  test('L2 — a page that takes long shows its shape, then the tornado, then says the connection is slow', async ({ page }) => {
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    const release = await hold(page, /\/v1\/providers/);
    await page.goto('/patient/care');
    const waiting = byId(page, 'loading-screen');
    await expect(waiting).toHaveAttribute('role', 'progressbar');
    await expect(byId(page, 'brand-loader')).toBeVisible();
    await shot(page, 'L02-page-shape-and-tornado');
    await expect(waiting).toHaveAccessibleName(/connection is slow/i, { timeout: 12_000 });
    release();
    await expect(waiting).toBeHidden();
  });

  test('L3 — on the way in there is the tornado, never an empty screen, and nothing is claimed before it is known', async ({ page }) => {
    await signInMobile(page, 'doctor.demo@demo.ghayarly.test');
    await expect(byId(page, 'clinician-dashboard')).toBeVisible();
    const me = await hold(page, /\/v1\/me$/);
    await page.goto('/clinician', { waitUntil: 'commit' });
    await expect(byId(page, 'passing-screen')).toBeVisible();
    await expect(byId(page, 'brand-loader')).toBeVisible();
    await page.unroute(`${API_URL}/v1/**`);
    const visits = await hold(page, /\/v1\/(provider\/me\/appointments|dashboard)/);
    me();
    await expect(byId(page, 'clinician-greeting')).toBeVisible();
    await expect(byId(page, 'loading-screen')).toBeVisible();
    await expect(page.getByText(/Nothing left on today/)).toHaveCount(0);
    await expect(byId(page, 'dashboard-availability')).toBeHidden();
    visits();
    await expect(byId(page, 'dashboard-availability')).toBeVisible();
  });
});

test.describe('Flow L — the phone asks for less movement', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('L4 — nothing moves, the switch says why, and every value is there', async ({ page }) => {
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto('/patient/health');
    await expect(byId(page, 'blood-type')).toHaveText(/O\+/);
    expect(await movingBesidesWaiting(page)).toEqual([]);
    // Once everything is there, nothing at all moves.
    await expect.poll(() => running(page)).toBe(0);
    await byId(page, 'motion-switch').scrollIntoViewIfNeeded();
    await expect(byId(page, 'motion-switch').locator('input')).toBeDisabled();
    await expect(page.getByText('Your phone asks for less movement').filter({ visible: true }).first()).toBeVisible();
  });

  test('L6 — a click in the same moment the mouse arrives is not lost, although the icon moves under it', async ({ page }) => {
    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    for (const [door, address] of [['go-doctor', /\/patient\/care/], ['go-reading', /\/patient\/readings/], ['go-store', /\/patient\/store/]] as const) {
      const box = (await byId(page, `${door}`).boundingBox())!;
      await page.mouse.move(2, 2);
      // Straight onto the icon in the middle, pressed and let go at once.
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
      await expect(page).toHaveURL(address);
      await page.goto('/patient');
      await expect(byId(page, 'patient-home')).toBeVisible();
      await expect(byId(page, 'go-store')).toBeVisible();
    }
  });
});
