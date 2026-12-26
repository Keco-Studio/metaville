import { expect, test, type Page } from '@playwright/test';

const LINES = ['The law "<b>Rot</b>" took effect', ...Array.from({ length: 7 }, (_, i) => `Something rather long happened in the town, number ${i}, and people still talk about it`)];
const box = (page: Page) => page.getByRole('dialog', { name: 'While you were away' });
async function back(page: Page, lines: string[]) {
  const asked: string[] = []; await page.route('**/api/since*', r => { asked.push(r.request().url()); return r.fulfill({ json: { world: 'x', days: 2, lines } }); });
  await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); await expect.poll(() => page.evaluate(() => localStorage.getItem('metaville-seen'))).not.toBeNull(); expect(asked).toEqual([]);
  await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('metaville-seen')!); localStorage.setItem('metaville-seen', JSON.stringify({ ...x, tick: 100 })); }); await page.evaluate(() => { addEventListener('pagehide', e => e.stopImmediatePropagation(), true); }); await page.reload(); return asked;
}
test('someone who comes back is told what they missed, once', async ({ page }) => {
  const asked = await back(page, LINES); await expect(box(page)).toContainText('The law "<b>Rot</b>" took effect'); await expect(box(page)).toContainText('2 days'); expect(asked).toHaveLength(1); expect(asked[0]).toContain('tick=100');
  expect(await box(page).evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth; })).toBe(true);
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeFocused(); await page.keyboard.press('Escape'); await expect(box(page)).toBeHidden(); await page.reload(); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); await page.waitForTimeout(500); await expect(box(page)).toBeHidden(); expect(asked).toHaveLength(1);
});
test('it closes with a tap, and says nothing if nothing happened', async ({ page }) => { await back(page, LINES); await box(page).getByText('people still talk').first().click(); await expect(box(page)).toBeHidden(); });
test('no news, no box', async ({ page }) => { const asked = await back(page, []); await expect.poll(() => asked.length).toBe(1); await page.waitForTimeout(300); await expect(box(page)).toBeHidden(); });
test('the page works where the browser keeps nothing', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); }); await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); await page.waitForTimeout(500); expect(errors).toEqual([]);
});
