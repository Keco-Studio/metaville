import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createWorld } from '@metaville/sim';
import { startServer } from '../../server/src/main';

/** How light the ground is to the left of the feet of whoever is followed, against the ground to the right. */
const sides = async (page: Page): Promise<number> => {
  const shot = (await page.locator('#game').screenshot()).toString('base64');
  const zoom = Number(await page.locator('body').getAttribute('data-zoom'));
  return page.evaluate(async ([b, z]) => {
    const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
    // The view is centred 30 pixels above the feet, and drawn at two or more times the size.
    const x = Math.round(i.width / 2), y = Math.round(i.height / 2) + 30 * z, k2 = z / 2, sum = (from: number): number => g.getImageData(from, y + 4 * k2, 40 * k2, 18 * k2).data.reduce((n, v, k) => (k % 4 === 3 ? n : n + v), 0); return sum(x - 72 * k2) / sum(x + 32 * k2);
  }, [shot, zoom] as const);
};
test('people throw shade to the left in the morning, to the right in the evening, and by the moon at night', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The same on every screen.');
  const srv = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-shade-')), 'world.db'), residents: 1, seed: 1, land: 'wild' }), { loop } = srv.inside; loop.pause();
  try {
    // Open grass, with nothing within five tiles.
    const at = (hour: number) => { const s = createWorld(1, 1, 'wild'), c = Object.values(s.characters)[0]!; s.tick = Math.round(hour * 3000); s.creatures = {}; c.driver = 'human'; c.pos = { x: 66, y: 46 }; return s; };
    const show = async (hour: number): Promise<number> => { const s = at(hour); loop.load(s); await expect(page.locator('body')).toHaveAttribute('data-tick', String(s.tick)); await page.waitForTimeout(1500); return sides(page); };
    loop.load(at(7)); await page.goto(`http://127.0.0.1:${srv.port}`); await expect(page.locator('body')).toHaveAttribute('data-following', /c/);
    const morning = await show(7), evening = await show(18.2), early = await show(22.5), late = await show(27.5);
    expect(morning).toBeLessThan(evening * 0.9); expect(early).toBeLessThan(late * 0.95);
  } finally { await srv.close(); }
});
