import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createWorld } from '@metaville/sim';
import { startServer } from '../../server/src/main';

test('empty buildings go dark at ten and light up again at five, on the very tick', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The same on every screen.');
  const srv = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-night-')), 'world.db'), residents: 10, seed: 4, land: 'settled' }), { loop } = srv.inside; loop.pause();
  try {
    // Everybody is out of doors, so nobody keeps a light on, or puts one out.
    const at = (tick: number) => { const s = createWorld(4, 10, 'settled'); s.tick = tick; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.pos = { x: 50, y: 48 }; } return s; };
    const body = page.locator('body'), dark = async () => (await body.getAttribute('data-dark') ?? '').split(' ').filter(Boolean).length, all = Object.keys(at(0).buildings).length;
    const step = async () => { loop.resume(); loop.step(); loop.pause(); await expect(body).toHaveAttribute('data-tick', String(loop.state.tick)); };
    loop.load(at(66_000 - 1)); await page.goto(`http://127.0.0.1:${srv.port}`); await expect(body).toHaveAttribute('data-tick', '65999'); expect(await dark()).toBe(0); await step(); await expect.poll(dark, { timeout: 2000 }).toBe(all);
    loop.load(at(87_000 - 1)); await expect(body).toHaveAttribute('data-tick', '86999'); await expect.poll(dark).toBe(all); await step(); await expect.poll(dark, { timeout: 2000 }).toBe(0);
  } finally { await srv.close(); }
});
