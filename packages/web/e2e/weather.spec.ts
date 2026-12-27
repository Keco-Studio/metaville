import { gunzipSync } from 'node:zlib';
import type { Season, ServerMessage, Weather } from '@metaville/shared';
import { expect, test, type Page } from '@playwright/test';

type Laws = Extract<ServerMessage, { t: 'laws' }>;
/** Opens the town under a sky of our choosing. What it gives back changes that sky. */
async function under(page: Page, season: Season, weather: Weather['kind']) {
  let send: (m: ServerMessage) => void = () => {}, laws: Laws | null = null, now = { season, weather };
  const dress = (l: Laws): Laws => ({ ...l, season: now.season, weather: { kind: now.weather, untilTick: 1e9 } });
  await page.routeWebSocket(/\/ws$/, ws => {
    send = m => ws.send(JSON.stringify(m));
    ws.connectToServer().onMessage(text => {
      const m = JSON.parse(typeof text === 'string' ? text : gunzipSync(text).toString()) as ServerMessage;
      if (m.t === 'laws') laws = m;
      send(m.t === 'laws' ? dress(m) : m.t === 'world' ? { ...m, season: now.season } : m);
    });
  });
  await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); await expect(page.locator('#climate')).not.toBeEmpty();
  return { turn: (s: Season, w: Weather['kind']) => { now = { season: s, weather: w }; send(dress(laws!)); }, send: (m: ServerMessage) => send(m) };
}
/** Average light of the picture, from 0 to 255, over its middle. */
const light = async (page: Page): Promise<number> => {
  const shot = (await page.locator('#game').screenshot()).toString('base64');
  return page.evaluate(async b => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d')!; g.drawImage(i, 0, 0, 40, 40); const d = g.getImageData(0, 0, 40, 40).data; let n = 0; for (let k = 0; k < d.length; k += 4) n += d[k]! + d[k + 1]! + d[k + 2]!; return n / 4800; }, shot);
};

test('winter comes while someone watches, without the picture standing still @alone', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  const sky = await under(page, 'summer', 'clear'); await expect(page.locator('#climate')).toHaveText('Summer, clear');
  // The whole town keeps still. Close up, the light depends on whether the person followed walks among trees or by the water.
  await page.getByRole('button', { name: 'Whole town' }).click(); await page.waitForTimeout(1500); const before = await light(page);
  await page.evaluate(() => { const w = window as unknown as { long: number[] }; w.long = []; new PerformanceObserver(l => w.long.push(...l.getEntries().map(e => e.duration))).observe({ entryTypes: ['longtask'] }); });
  sky.turn('winter', 'clear'); await expect(page.locator('#climate')).toHaveText('Winter, clear');
  // It is painted a little in every frame: 3 seconds on a quiet computer, about 15 on one six times as slow.
  await expect.poll(() => light(page), { timeout: 45_000 }).toBeGreaterThan(before + 20);
  const long = await page.evaluate(() => (window as unknown as { long: number[] }).long);
  // At most 100 ms on a quiet computer. The rest is for whatever else the computer is doing.
  expect(Math.max(0, ...long)).toBeLessThan(250);
  sky.turn('spring', 'rain'); await expect.poll(() => light(page), { timeout: 45_000 }).toBeLessThan(before + 10); expect(errors).toEqual([]);
});
test('with reduced motion rain is told and seen in the light, but nothing falls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); const sky = await under(page, 'summer', 'clear'); await page.waitForTimeout(1000); const before = await light(page);
  sky.turn('summer', 'storm'); await expect(page.locator('#climate')).toHaveText('Summer, storm'); await expect.poll(() => light(page)).toBeLessThan(before - 15);
});
test('the clock, the weather and the button fit beside each other', async ({ page }) => {
  await under(page, 'summer', 'drought'); expect(await page.evaluate(() => { const [a, b] = [...document.querySelectorAll('#top > *')].map(e => e.getBoundingClientRect()); return a!.right <= b!.left && b!.right <= innerWidth; })).toBe(true);
});
