import { expect, test } from '@playwright/test';
import { byId, shot, signInMobile } from './helpers';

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
