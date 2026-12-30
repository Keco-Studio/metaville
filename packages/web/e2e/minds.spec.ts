import { expect, test, type Page } from '@playwright/test';
import type { ServerMessage } from '@metaville/shared';
import { MINDS_PORT } from '../../../playwright.config';

test.use({ baseURL: `http://127.0.0.1:${MINDS_PORT}` });
const fits = (page: Page) => page.evaluate(() => {
  const c = document.getElementById('caption')!, r = c.getBoundingClientRect(), clock = document.getElementById('clock')!.getBoundingClientRect();
  return c.scrollWidth <= c.clientWidth && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.top > clock.bottom;
});

/** Opens the page and looks at somebody who lives there. A traveller may have just come to town, and the camera turns to them, but nobody hears what they think. */
const visit = async (page: Page): Promise<void> => {
  await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-following', /./);
  await page.evaluate(() => document.querySelector<HTMLElement>('#people button[data-id^="c"]')!.click()); await expect(page.locator('body')).toHaveAttribute('data-following', /^c/);
};

test('the thought of the person on screen is shown, and fits', async ({ page }) => {
  await visit(page);
  await expect(page.locator('#line.thought')).toContainText('<b>Grain</b> is dear today.');
  await expect(page.locator('#line b')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});
test('a thought gives way to what is going on, until something is said', async ({ page }) => {
  let say: (m: ServerMessage) => void = () => {};
  // The camera stays on one person: turning to the next would bring up what that one thinks.
  let scenes = 0; await page.routeWebSocket(/\/ws$/, ws => { ws.connectToServer().onMessage(m => { if (!String(m).startsWith('{"t":"scene"') || scenes++ === 0) ws.send(m); }); say = m => ws.send(JSON.stringify(m)); });
  await visit(page);
  await expect(page.locator('#line.thought')).toBeVisible(); await expect(page.locator('#line')).toBeHidden({ timeout: 12_000 }); await expect(page.locator('#doing')).toContainText(/\w+( is |, \w+: )/);
  const me = (await page.locator('body').getAttribute('data-following'))!;
  const [mine, other] = await page.evaluate(id => { const all = [...document.querySelectorAll<HTMLElement>('#people button')]; return [all.find(b => b.dataset.id === id)!.textContent!, all.find(b => b.dataset.id !== id)!.dataset.id!]; }, me);
  say({ t: 'events', events: [{ tick: Number(await page.locator('body').getAttribute('data-tick')), type: 'talked', actorId: me, targetId: other, data: { text: `<i>Four</i> a sack? ${'Never. '.repeat(24)}` } }] });
  await expect(page.locator('#line')).toContainText('<i>Four</i> a sack?'); await expect(page.locator('#plate')).toHaveText(mine);
  expect(await fits(page)).toBe(true);
});
