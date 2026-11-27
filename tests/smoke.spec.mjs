// Loads the tracker offline (Supabase blocked) and checks every page renders without errors.
import { test, expect } from '@playwright/test';

const pages = ['dash', 'inits', 'init/SSD', 'qc', 'spons', 'sp/s0', 'avail', 'gloss', 'me/Ashton'];

test('every page renders from the bundled snapshot', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/supabase/, (r) => r.abort());
  await page.goto('/tracker.html');
  for (const p of pages) {
    await page.evaluate((h) => (location.hash = h), p);
    await expect(page.locator('main')).not.toBeEmpty();
  }
  await expect(page.locator('#side img[alt="UKECareers"]')).toBeVisible();
  expect(errors).toEqual([]);
});
