import { expect, test, type Page } from '@playwright/test';
import type { ServerMessage } from '@metaville/shared';
import { MINDS_PORT } from '../../../playwright.config';

test.use({ baseURL: `http://127.0.0.1:${MINDS_PORT}` });
const fits = (page: Page) => page.evaluate(() => {
  const c = document.getElementById('caption')!, r = c.getBoundingClientRect(), clock = document.getElementById('clock')!.getBoundingClientRect();
  return c.scrollWidth <= c.clientWidth && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.top > clock.bottom;
});

test('the thought of the person on screen is shown, and fits', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#caption em')).toContainText('<b>Grain</b> is dear today.');
  await expect(page.locator('#caption em b')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});
test('what is said to them shows for a while instead', async ({ page }) => {
  let say: (m: ServerMessage) => void = () => {};
  await page.routeWebSocket(/\/ws$/, ws => { ws.connectToServer(); say = m => ws.send(JSON.stringify(m)); });
  await page.goto('/');
  await expect(page.locator('#caption em')).toBeVisible();
  const me = (await page.locator('body').getAttribute('data-following'))!;
  const [mine, other] = await page.evaluate(id => { const all = [...document.querySelectorAll<HTMLElement>('#people button')]; return [all.find(b => b.dataset.id === id)!.textContent!, all.find(b => b.dataset.id !== id)!.dataset.id!]; }, me);
  say({ t: 'events', events: [{ tick: 1, type: 'talked', actorId: me, targetId: other, data: { text: `<i>Four</i> a sack? ${'Never. '.repeat(24)}` } }] });
  await expect(page.locator('#caption .said')).toContainText(`${mine}: "<i>Four</i> a sack?`);
  await expect(page.locator('#caption em')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await expect(page.locator('#caption em')).toBeVisible({ timeout: 12_000 });
  await expect(page.locator('#caption .said')).toHaveCount(0);
});
