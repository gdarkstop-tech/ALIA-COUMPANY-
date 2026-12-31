import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { API_URL, apiSession, byId, DEMO_PASSWORD, shot, signInMobile, syntheticJpeg } from './helpers';

const PATIENT = 'patient.demo@demo.ghayarly.test';
type Api = Awaited<ReturnType<typeof apiSession>>;

async function axe(page: Page, name: string) {
  await page.waitForTimeout(1200);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`), `${name}: axe`).toEqual([]);
}

/**
 * Flow M — measuring a wound on its photo, and the assistant without a model. The features are off by default: they are
 * turned on for this run and restored. The photos are drawings with a coin (apps/api/src/db/demo-wound.ts), of known size.
 */
test.describe.serial('Flow M — wound scan and the assistant’s library', () => {
  let admin: Api;
  const before: Record<string, boolean> = {};
  const KEYS = ['wound.registry', 'wound.scan', 'assistant.library'];
  const set = async (key: string, enabled: boolean) => {
    const r = await admin.patch(`/v1/admin/features/${key}`, { data: { enabled, evidenceRef: 'AUTOMATED TEST ONLY — not an approval' } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };

  test.beforeAll(async () => {
    admin = await apiSession('admin.demo@demo.ghayarly.test', DEMO_PASSWORD);
    const flags = (await (await admin.get('/v1/admin/features')).json()) as { key: string; enabled: boolean }[];
    for (const k of KEYS) {
      before[k] = flags.find((f) => f.key === k)!.enabled;
      await set(k, true);
    }
    execFileSync('pnpm', ['-s', 'db:demo-wound'], {
      cwd: resolve(__dirname, '../../apps/api'),
      env: { ...process.env, DEMO_API: API_URL, DEMO_ORIGIN: String(test.info().project.use.baseURL), DEMO_PASSWORD },
    });
  });
  test.afterAll(async () => {
    for (const k of KEYS) await set(k, before[k]!);
  });

  test('M1 — circle, proposed edge moved by hand, coin, size, comparison', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await page.goto('/patient/wounds');
    await page.getByText('جرح تجريبي').first().click();
    await expect(byId(page, 'wound-scan-shapes')).toBeVisible();
    await expect(byId(page, 'wound-scan-note')).toBeVisible();
    await expect(byId(page, 'scan-row-1')).toContainText('cm²');
    await expect(byId(page, 'scan-row-14')).toContainText(/Smaller than Day 8|Smaller than Day 7/);
    await axe(page, 'wound with sizes');

    await byId(page, 'wound-photo-day-1').click();
    await byId(page, 'wound-photo-measure').click();
    await expect(byId(page, 'wound-scan')).toBeVisible();
    await byId(page, 'scan-again').click();
    await expect(byId(page, 'scan-step-AROUND')).toBeVisible();
    const board = byId(page, 'scan-board');
    await board.scrollIntoViewIfNeeded();
    const drag = async (from: [number, number], to: [number, number]) => {
      const b = (await board.boundingBox())!;
      const at = ([x, y]: [number, number]) => [b.x + x * b.width, b.y + y * b.height] as const;
      await page.mouse.move(...at(from));
      await page.mouse.down();
      await page.mouse.move(...at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]));
      await page.mouse.move(...at(to));
      await page.mouse.up();
    };
    await drag([0.5, 0.5], [0.42, 0.5]);
    await axe(page, 'scan, step 1');
    await byId(page, 'scan-find').click();
    await expect(byId(page, 'scan-step-EDGE')).toBeVisible();
    await shot(page, 'M1-edge');
    await byId(page, 'scan-edge-ok').click();
    await byId(page, 'scan-scale-COIN').click();
    await expect(byId(page, 'scan-save')).toHaveCount(0);
    await byId(page, 'scan-find-coin').click();
    await expect(byId(page, 'scan-measure')).toContainText('mm');
    // The drawing is 46 × 31 mm.
    const [length, width] = (await byId(page, 'scan-measure').innerText()).match(/\d+(?= mm)/g)!.map(Number);
    expect(Math.abs(length! - 46)).toBeLessThanOrEqual(3);
    expect(Math.abs(width! - 31)).toBeLessThanOrEqual(3);
    await axe(page, 'scan, step 3');
    await byId(page, 'scan-save').click();
    await expect(byId(page, 'scan-done')).toBeVisible();
    await shot(page, 'M1-size-over-time');
    await byId(page, 'scan-done').click();
    await expect(byId(page, 'wound-scan-shapes')).toBeVisible();
  });

  test('M1b — from the bar: photograph the wound, and measuring it starts by itself', async ({ page }) => {
    const api = await apiSession(PATIENT, DEMO_PASSWORD);
    const self = ((await (await api.get('/v1/patients')).json()) as { id: string; relationship: string }[]).find((p) => p.relationship === 'SELF')!;
    const wounds = (await (await api.get(`/v1/patients/${self.id}/wounds`)).json()) as { id: string; label: string; status: string }[];
    const wound = wounds.find((w) => w.label.includes('جرح تجريبي'))!;
    const ids = async () => ((await (await api.get(`/v1/wounds/${wound.id}`)).json()) as { images: { id: string }[] }).images.map((i) => i.id);
    const known = await ids();
    try {
      await signInMobile(page, PATIENT);
      await byId(page, 'tab-scan').click();
      await axe(page, 'scan tab');
      await shot(page, 'M1b-tab');
      await byId(page, 'scan-now').click();
      await expect(byId(page, 'scan-sheet')).toBeVisible();
      await byId(page, `scan-wound-${wounds.filter((w) => w.status === 'OPEN').findIndex((w) => w.id === wound.id)}`).click();
      await axe(page, 'scan sheet');
      await shot(page, 'M1b-sheet');
      const picture = await syntheticJpeg(page, 120);
      const chooser = page.waitForEvent('filechooser');
      await byId(page, 'scan-choose-photo').click();
      await (await chooser).setFiles({ name: 'wound.jpg', mimeType: 'image/jpeg', buffer: picture });
      await expect(byId(page, 'wound-scan')).toBeVisible();
      await expect(byId(page, 'scan-step-AROUND')).toBeVisible();
      await expect(page.getByTestId('scan-sheet')).toHaveCount(0);
      expect((await ids()).filter((i) => !known.includes(i))).toHaveLength(1);
      await page.goBack();
      await expect(byId(page, 'tab-scan')).toBeVisible();
      // Another wound: the first question is where it is.
      await byId(page, 'scan-now').click();
      await byId(page, 'scan-wound-new').click();
      await expect(byId(page, 'wound-new-sheet')).toBeVisible();
    } finally {
      for (const id of (await ids()).filter((i) => !known.includes(i))) await api.delete(`/v1/wound-images/${id}`);
    }
  });

  test('M2 — the assistant answers from the library and never calls itself AI', async ({ page }) => {
    await signInMobile(page, PATIENT);
    await page.goto('/patient/assistant');
    await expect(byId(page, 'assistant-library')).toBeVisible();
    await axe(page, 'assistant home');
    await byId(page, 'assistant-ask-SIZE').click();
    const answer = byId(page, 'assistant-message-assistant-LIBRARY');
    await expect(answer).toContainText('cm²');
    await expect(answer).toContainText('From the app’s library');
    await byId(page, 'assistant-input').fill('I have chest pain');
    await byId(page, 'assistant-send').click();
    await expect(byId(page, 'assistant-message-assistant-EMERGENCY_GUIDANCE')).toBeVisible();
    await axe(page, 'assistant chat');
    await byId(page, 'assistant-action-WOUNDS').first().click();
    await page.waitForURL(/patient\/wounds/);
    await expect(page.getByText('جرح تجريبي').filter({ visible: true }).first()).toBeVisible();
  });
});
