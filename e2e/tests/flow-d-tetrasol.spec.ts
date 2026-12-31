import { expect, test } from '@playwright/test';
import { apiSession, byId, DEMO_PASSWORD, shot, signInMobile } from './helpers';

/**
 * Flow D — TetraSol: Patient Home → TetraSol Care → Catalog → Product Details → Cart/Checkout
 * preview. The checkout must be unmistakably simulated: no order, no charge.
 */
test('Flow D — TetraSol-only store with simulated checkout', async ({ page }) => {
  await signInMobile(page, 'patient.demo@demo.ghayarly.test');
  await expect(byId(page, 'patient-home')).toBeVisible();
  // The official TetraSol logo marks every TetraSol surface.
  await expect(byId(page, 'home-tetrasol-logo')).toHaveAccessibleName('TetraSol');
  await byId(page, 'home-tetrasol').click();

  await expect(byId(page, 'tetrasol-store')).toBeVisible();
  await expect(byId(page, 'store-demo-notice')).toBeVisible();
  await expect(byId(page, 'tetrasol-logo')).toBeVisible();
  await expect(byId(page, 'product-grid')).toContainText('TetraSol');
  await shot(page, 'D01-catalog');

  await byId(page, 'product-demo-tetrasol-gel').click();
  await expect(byId(page, 'product-detail')).toBeVisible();
  await expect(byId(page, 'product-name')).toHaveText('TetraSol Gel');
  await expect(byId(page, 'product-price')).toContainText('495');
  // "Recommended by doctors" never stands alone: the reason and the published source are under it.
  await expect(byId(page, 'product-recommended')).toContainText('Recommended by doctors');
  await expect(byId(page, 'product-recommended')).toContainText('doi 10.1177/15347346251413947');
  await expect(byId(page, 'product-usage')).toContainText('Apply a thin layer');
  // A patient gets the patients' text, not the doctors' or the nurses'.
  await expect(byId(page, 'product-for-PATIENT')).toContainText('Why the gel?');
  await expect(page.getByText('Clinical evidence')).toHaveCount(0);
  await expect(byId(page, 'brand-site')).toContainText('tetrasolusa.com');
  // The page says what is real and what is not.
  await expect(byId(page, 'product-demo-notice')).toContainText('nothing is delivered');
  await shot(page, 'D02-product-detail');
  await byId(page, 'add-to-cart').click();
  await expect(byId(page, 'toast')).toContainText('Added to cart');

  await page.goto('/patient/cart');
  await expect(byId(page, 'cart-screen')).toBeVisible();
  await expect(byId(page, 'cart-line-demo-tetrasol-gel')).toBeVisible();
  await shot(page, 'D03-cart');
  await byId(page, 'go-checkout').click();

  await expect(byId(page, 'checkout-screen')).toBeVisible();
  await expect(byId(page, 'simulated-notice')).toContainText('no payment will be taken');
  await expect(byId(page, 'payment-status')).toHaveText('Not configured');
  await expect(byId(page, 'place-order')).toHaveAttribute('aria-disabled', 'true');
  // Delivery address is collected, but nothing can be ordered while Paymob is not configured.
  await expect(byId(page, 'delivery-governorate')).toBeVisible();
  await byId(page, 'delivery-address').fill('12 Example Street, Building 4, Floor 2');
  await expect(byId(page, 'place-order')).toHaveAttribute('aria-disabled', 'true');
  await expect(byId(page, 'place-order')).toContainText('disabled until payments are configured');
  await shot(page, 'D04-checkout-preview');

  // Order history exists and is honest: no orders were created.
  await page.goto('/patient/orders');
  await expect(byId(page, 'orders-screen')).toBeVisible();
  await expect(byId(page, 'orders-empty')).toBeVisible();
});

/**
 * Ordering is off by default; it is switched on for this run and restored afterwards. No payment provider is
 * connected, so the clearly labelled test card settles the order (ADR 0036): the server decides the outcome.
 */
test('Flow D2 — card only: a delivery price per governorate, the test card, and the way to the door', async ({ page }) => {
  test.setTimeout(150_000);
  const admin = await apiSession('admin.demo@demo.ghayarly.test', DEMO_PASSWORD);
  const checkout = async (enabled: boolean) => {
    const r = await admin.patch('/v1/admin/features/commerce.checkout', { data: { enabled, evidenceRef: 'AUTOMATED TEST ONLY — not an approval' } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };
  const zones = (await (await admin.get('/v1/admin/ops/delivery-zones')).json()) as { governorate: string; feePiasters: number | null; active: boolean }[];
  const zone = async (governorate: string, body: object) => {
    const r = await admin.put(`/v1/admin/ops/delivery-zones/${governorate}`, { data: body });
    expect(r.ok(), await r.text()).toBeTruthy();
  };
  const before = ['CAIRO', 'ASWAN'].map((g) => zones.find((z) => z.governorate === g)!);
  try {
    await checkout(true);
    await zone('CAIRO', { feePiasters: 4000, active: true, etaMinDays: 1, etaMaxDays: 2 });
    await zone('ASWAN', { feePiasters: 11000, active: true, etaMinDays: 4, etaMaxDays: 6 });

    await signInMobile(page, 'patient.demo@demo.ghayarly.test');
    await expect(byId(page, 'patient-home')).toBeVisible();
    await page.goto('/patient/product/demo-tetrasol-gel');
    await byId(page, 'add-to-cart').click();
    await expect(byId(page, 'toast')).toContainText('Added to cart');
    await page.goto('/patient/checkout');
    await expect(byId(page, 'test-card-notice')).toContainText('Nothing is charged');
    // Every governorate has its own price, beside its name; one without delivery says so.
    await byId(page, 'delivery-governorate').click();
    await expect(byId(page, 'delivery-governorate-option-CAIRO')).toContainText('40');
    await expect(byId(page, 'delivery-governorate-option-ASWAN')).toContainText('110');
    await expect(byId(page, 'delivery-governorate-option-LUXOR')).toContainText('No delivery yet');
    await byId(page, 'delivery-governorate-option-ASWAN').click();
    await expect(byId(page, 'delivery-price')).toContainText('110');
    await byId(page, 'delivery-recipient').fill('E2E Patient');
    await byId(page, 'delivery-phone').fill('01012345678');
    await byId(page, 'delivery-city').fill('Aswan');
    await byId(page, 'delivery-address').fill('12 Example Street, Building 4, Floor 2');
    // By card and nothing else.
    await expect(byId(page, 'payment-method')).toContainText('Bank card');
    await expect(page.getByText(/cash on delivery/i)).toHaveCount(0);
    await shot(page, 'D05-checkout-card');
    await byId(page, 'place-order').click();

    // The test card never asks for a number.
    await expect(byId(page, 'test-card-sheet')).toBeVisible();
    await expect(byId(page, 'test-card-sheet').locator('input')).toHaveCount(0);
    await byId(page, 'test-card-refuse').click();
    await expect(byId(page, 'order-payment-failed')).toBeVisible();
    await expect(byId(page, 'order-journey')).toHaveCount(0);
    await byId(page, 'order-pay').click();
    await byId(page, 'test-card-pay').click();
    await expect(byId(page, 'order-journey-title')).toHaveText('Your checkout is approved');
    await shot(page, 'D06-approved');
    await expect(byId(page, 'order-journey-title')).toHaveText('On its way to you', { timeout: 40_000 });
    await expect(byId(page, 'order-map')).toBeVisible();
    await expect(byId(page, 'order-journey')).toContainText('not the courier’s live position');
    await shot(page, 'D07-on-the-way');
  } finally {
    for (const z of before) await zone(z.governorate, { feePiasters: z.feePiasters, active: z.active });
    await checkout(false);
  }
});
