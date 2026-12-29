import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createWorld } from '@metaville/sim';
import { startServer } from '../../server/src/main';

test('a home shows the new trade of its owner to somebody who was watching all along', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The same on every screen.');
  const srv = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-trade-')), 'world.db'), residents: 1, seed: 1, land: 'settled' }), { loop } = srv.inside; loop.pause();
  try {
    const s = createWorld(1, 1, 'settled'), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!, d = s.rules.buildings.house!; s.tick = 23 * 3000; c.driver = 'human'; c.pos = { x: home.pos.x + 1, y: home.pos.y + d.h }; c.needs = { fed: 100, energy: 20, health: 100 }; c.plan = [{ type: 'sleep' }];
    const looks = page.locator('body'), step = async (n: number) => { loop.resume(); for (let i = 0; i < n; i++) loop.step(); loop.pause(); await expect(looks).toHaveAttribute('data-tick', String(loop.state.tick)); };
    loop.load(s); await page.goto(`http://127.0.0.1:${srv.port}`); await expect(looks).toHaveAttribute('data-following', c.id); await step(10);
    await expect(looks).toHaveAttribute('data-looks', new RegExp(`house.*${c.job}`)); loop.state.characters[c.id]!.job = 'healer'; await step(10); await expect(looks).toHaveAttribute('data-looks', /house.*healer/);
  } finally { await srv.close(); }
});
