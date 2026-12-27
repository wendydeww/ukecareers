import { test, expect } from '@playwright/test';

test.describe('Excel-style KeyTips', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/supabase/, (r) => r.abort());
    await page.goto('/tracker.html');
    await expect(page.locator('#side a[data-nav="dash"]')).toBeVisible();
  });

  test('tapping Alt toggles badges and typing a code activates the target', async ({ page }) => {
    // Solo Alt tap opens KeyTips.
    await page.keyboard.press('Alt');
    const layer = page.locator('#keytips-layer');
    await expect(layer).toBeVisible();
    const badgeCount = await layer.locator('.kt-badge').count();
    expect(badgeCount).toBeGreaterThan(5);

    // Sidebar Search button is the first interactive element in #side -> digit 1.
    await page.keyboard.press('Digit1');
    await expect(layer).toHaveCount(0);
    await expect(page.locator('#dlg[open] #cmd_q')).toBeVisible();
  });

  test('Alt+key chord does not trigger KeyTips', async ({ page }) => {
    await page.keyboard.down('Alt');
    await page.keyboard.press('KeyK');
    await page.keyboard.up('Alt');
    await expect(page.locator('#keytips-layer')).toHaveCount(0);
  });

  test('scopes KeyTips to an open dialog and Escape dismisses KeyTips without closing dialog', async ({ page }) => {
    // Open global search modal via '/'
    await page.keyboard.press('/');
    const dlg = page.locator('#dlg');
    await expect(dlg).toHaveAttribute('open', '');

    // Tap Alt while dialog is open -> overlay mounts inside #dlg (top layer).
    await page.keyboard.press('Alt');
    await expect(dlg.locator('#keytips-layer')).toBeVisible();

    // Escape closes KeyTips only, keeping the dialog open.
    await page.keyboard.press('Escape');
    await expect(page.locator('#keytips-layer')).toHaveCount(0);
    await expect(dlg).toHaveAttribute('open', '');
  });
});
