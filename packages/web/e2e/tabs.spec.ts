import { expect, test, type Page } from '@playwright/test';

const M = { collapsed: 1, fed: 60, sales: 10, treasury: 5 };
async function open(page: Page) { await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); await page.getByRole('button', { name: 'Whole town' }).click(); }
const tab = (page: Page, name: string) => page.getByRole('tab', { name }), body = (page: Page) => page.getByRole('tabpanel');
const fits = (page: Page) => page.evaluate(() => { const p = document.getElementById('panel')!; return p.scrollWidth <= p.clientWidth && document.documentElement.scrollWidth <= innerWidth; });

test('an empty town shows a sentence in every tab, not a blank', async ({ page }) => {
  // A beast may strike in the first minutes, and that is history.
  await page.route('**/api/history*', r => r.fulfill({ json: { events: [], more: null } }));
  await open(page); for (const [name, text] of [['Prices', /Nothing has been sold/], ['Laws', /No law/], ['History', /Nothing worth/]] as const) { await tab(page, name).click(); await expect(body(page)).toContainText(text); } await tab(page, 'World').click(); await expect(page.getByRole('list', { name: 'News' })).toBeVisible();
});
test('tabs work with arrow keys', async ({ page }) => {
  await open(page); await tab(page, 'World').focus(); await page.keyboard.press('ArrowRight'); await expect(tab(page, 'Prices')).toBeFocused(); await expect(tab(page, 'Prices')).toHaveAttribute('aria-selected', 'true'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await expect(tab(page, 'History')).toBeFocused(); await page.keyboard.press('Home'); await expect(tab(page, 'World')).toBeFocused(); await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1);
});
test('prices, laws and history can be read, and fit', async ({ page }) => {
  const points = Array.from({ length: 24 }, (_, i) => [18_000 + i * 3000, i % 5 === 0 ? null : 3 + (i % 7)]);
  await page.route('**/api/prices?days=*', r => r.fulfill({ json: { from: 18_000, to: 90_000, items: ['Grain', 'A very long name for a thing indeed'].map((name, i) => ({ item: `i${i}`, name, last: 4, points })) } }));
  await page.route('**/api/laws', r => r.fulfill({ json: { past: [{ id: 'l1', title: 'A <b>higher</b> fee', reason: 'The treasury is empty. '.repeat(10), prediction: 'It fills.', outcome: 'enacted', tick: 90_000, for: 2, against: 3, before: M, day1: { ...M, sales: 14 }, day3: null }] } }));
  await page.route('**/api/history*', r => r.fulfill({ json: { events: [{ tick: r.request().url().includes('before') ? 20_000 : 90_000, type: 'first_made', actorId: 'c11', data: { item: 'iron_tool' } }], more: r.request().url().includes('before') ? null : 7 } }));
  await open(page); await tab(page, 'Prices').click(); await expect(body(page).getByRole('img', { name: /Grain: .* coins now/ })).toBeVisible(); await page.getByRole('button', { name: '7 days' }).click(); await expect(page.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true'); expect(await fits(page)).toBe(true);
  await tab(page, 'Laws').click(); await expect(body(page)).toContainText('A <b>higher</b> fee'); await expect(body(page)).toContainText('It fills.'); await expect(body(page)).toContainText('sales a day 10 → 14'); expect(await fits(page)).toBe(true);
  await tab(page, 'History').click(); await expect(body(page)).toContainText('made the first iron tool'); await page.getByRole('button', { name: 'Earlier' }).click(); await expect(body(page)).toContainText('Day 1, 06:00'); await expect(page.getByRole('button', { name: 'Earlier' })).toBeHidden(); expect(await fits(page)).toBe(true);
});
test('when the facts cannot be fetched, it says so', async ({ page }) => { await page.route('**/api/**', r => r.fulfill({ status: 500, body: 'no' })); await open(page); await tab(page, 'Laws').click(); await expect(body(page)).toContainText('could not be fetched'); });
