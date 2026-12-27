import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { cloneState, createWorld, lawful } from '@metaville/sim';
import { startServer } from '../../server/src/main';

/** A town with ground set aside for three uses. */
function planned() {
  const s = createWorld(7, 11, 'wild'), by = Object.keys(s.characters)[0]!, r = lawful(s, [{ in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 9, powers: ['plan'] } }]); if (!r.ok) throw new Error(r.reason);
  const at = (x: number, y: number) => ({ x, y, w: 12, h: 10, by, why: 'it is needed', against: [] }); s.rules = r.rules; s.offices = { planner: { holders: [by], votes: {}, until: 600_000 } };
  s.plan = { areas: { square: at(42, 44), homes: at(55, 44), farms: at(43, 55) } }; return s;
}
for (const [name, viewport, deviceScaleFactor] of [['a wide screen', { width: 1280, height: 800 }, 1], ['a sharp phone', { width: 390, height: 664 }, 3]] as const) test.describe(name, () => {
  test.use({ viewport, deviceScaleFactor });
  test('the names of the ground can be read, apart from each other, and each is there once however often the town is drawn anew', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'It sets its own size.');
    const srv = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-plan-')), 'world.db'), residents: 11, seed: 7, land: 'wild' }); srv.inside.loop.pause();
    try {
      const s = planned(), body = page.locator('body'), signs = async () => JSON.parse(await body.getAttribute('data-signs') ?? '[]') as { of: string; x: number; y: number; w: number; h: number }[];
      srv.inside.loop.load(cloneState(s)); await page.goto(`http://127.0.0.1:${srv.port}`); await page.getByRole('button', { name: 'Whole town' }).click(); await expect(body).toHaveAttribute('data-whole', '');
      const names = async () => (await signs()).map(n => n.of).sort(); await expect.poll(names).toEqual(['farms', 'homes', 'square']);
      await expect.poll(async () => (await signs()).every(n => n.h >= 17 && n.h <= 22)).toBe(true); const all = await signs();
      for (const a of all) for (const b of all) if (a !== b) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${a.of} on ${b.of}`).toBe(false);
      for (let i = 0; i < 4; i++) { const next = cloneState(s); next.tick += i + 1; srv.inside.loop.load(next); await page.waitForTimeout(300); await expect.poll(names).toEqual(['farms', 'homes', 'square']); }
      const none = cloneState(s); delete none.plan; none.tick += 9; srv.inside.loop.load(none); await expect.poll(names).toEqual([]);
    } finally { await srv.close(); }
  });
});
