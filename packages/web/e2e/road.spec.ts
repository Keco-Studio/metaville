import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createItem, createWorld, distance, footprint, lawful, tilePay } from '@metaville/sim';
import { startServer } from '../../server/src/main';

/** What the ground looks like to the eye at the middle of each of these tiles: grass is green, dug earth brown, stone grey. */
async function ground(page: Page, tiles: { x: number; y: number }[]): Promise<string> {
  const signs = JSON.parse(await page.locator('body').getAttribute('data-signs') ?? '[]') as { of: string; x: number; y: number; w: number }[], by = Object.fromEntries(signs.map(n => [n.of, { x: n.x + n.w * 0.3, y: n.y }]));
  if (!by.square || !by.homes || !by.farms) return 'no signs';
  // The names stand at corners whose places on the map are known, so any other place can be worked out.
  const wide = (by.homes.x - by.square.x) / 13, high = (by.farms.y - by.square.y) / 11, at = tiles.map(t => [by.square!.x + (t.x + 0.5 - 42) * wide, by.square!.y + (t.y + 0.5 - 54) * high]);
  const shot = (await page.locator('#game canvas').screenshot({ scale: 'css' })).toString('base64');
  return page.evaluate(async ([b, at, w, h]) => {
    const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
    return at.map(([x, y]) => { const d = g.getImageData(Math.round(x! - w / 4), Math.round(y! - h / 4), Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2))).data, m = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) for (const j of [0, 1, 2]) m[j]! += d[k + j]! / (d.length / 4);
      const [r, gr, bl] = m as [number, number, number]; return Math.max(r, gr, bl) - Math.min(r, gr, bl) < 32 ? 'stone' : gr > r ? 'grass' : 'earth'; }).join(' ');
  }, [shot, at, wide, high] as const);
}
test('a road is seen as earth where it is to come and as stone where somebody has laid it, and the news tells of the last one', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'It sets its own size.'); await page.setViewportSize({ width: 1280, height: 800 });
  const srv = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-road-')), 'world.db'), residents: 11, seed: 7, land: 'wild', speed: 20 }); srv.inside.loop.pause();
  try {
    const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), a = all[0]!, row = Array.from({ length: 6 }, (_, i) => ({ x: 44 + i, y: 49 })), way = { x: 43, y: 47, w: 8, h: 5 }, spot = (x: number, y: number) => ({ x, y, w: 12, h: 10, by: a.id, why: 'it is needed', against: [] });
    const r = lawful(s, [{ in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 9, powers: ['plan'] } }]); if (!r.ok) throw new Error(r.reason);
    s.rules = r.rules; s.offices = { planner: { holders: [a.id], votes: {}, until: 600_000 } }; s.plan = { areas: { square: spot(42, 44), homes: spot(55, 44), farms: spot(43, 55) } };
    s.tick = 36_000; s.creatures = {}; s.treasury += 500; s.ledger.coins += 500; all.forEach((c, i) => { c.driver = 'human'; c.plan = []; c.current = null; c.pos = { x: 70 + i, y: 30 }; }); a.pos = { x: 50, y: 50 }; createItem(s, { kind: 'character', id: a.id }, 'stone', 2);
    for (const n of Object.values(s.nodes)) if (distance(n.pos, way) < 4) delete s.nodes[n.id]; for (const b of Object.values(s.buildings)) { const f = footprint(s.rules, b); if (f.x < 53 && f.x + f.w > 40 && f.y < 56 && f.y + f.h > 45) delete s.buildings[b.id]; }
    for (let y = way.y; y < way.y + way.h; y++) for (let x = way.x; x < way.x + way.w; x++) s.terrain[y * s.width + x] = 'grass';
    const home = Object.values(s.buildings)[0]!.id, laid = row.slice(0, 2).map(p => p.y * s.width + p.x), before = structuredClone(s); delete before.roads;
    srv.inside.loop.load(before); await page.goto(`http://127.0.0.1:${srv.port}`); await page.getByRole('button', { name: 'Whole town' }).click(); await expect(page.locator('body')).toHaveAttribute('data-whole', '');
    await expect.poll(() => ground(page, row)).toBe('grass grass grass grass grass grass');

    s.roads = { laid, going: { to: home, tiles: row.slice(2, 4), of: 4, by: a.id, why: '6 people went this way', against: [] } }; s.tick += 10; srv.inside.loop.load(s);
    await expect.poll(() => ground(page, row)).toBe('stone stone earth earth grass grass');

    // Two stones are carried there, and the town pays for each.
    const now = srv.inside.loop.state, me = now.characters[a.id]!, coins = me.coins, pay = tilePay(now); me.plan = [{ type: 'build', pave: true }, { type: 'build', pave: true }]; srv.inside.loop.resume();
    await expect(page.getByRole('list', { name: 'News' })).toContainText(`${a.name} laid the last stone of the road`, { timeout: 20_000 }); await expect.poll(() => ground(page, row)).toBe('stone stone stone stone grass grass');
    expect(me.coins).toBe(coins + 2 * pay); expect(me.items.filter(k => k.item === 'stone')).toEqual([]); await page.screenshot({ path: info.outputPath('road.png') });
  } finally { await srv.close(); }
});
