import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cloneState, createWorld, lawful } from '@metaville/sim';
import { startServer } from '../../server/src/main';

type Sign = { of: string; x: number; y: number; w: number; h: number };
const signsOf = async (page: Page): Promise<Sign[]> => JSON.parse(await page.locator('body').getAttribute('data-signs') ?? '[]') as Sign[];
const open = () => startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-plan-')), 'world.db'), residents: 11, seed: 7, land: 'wild' });
const wholeTown = async (page: Page, port: number): Promise<void> => { await page.goto(`http://127.0.0.1:${port}`); await page.getByRole('button', { name: 'Whole town' }).click(); await expect(page.locator('body')).toHaveAttribute('data-whole', ''); };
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
test.describe('after a change', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'It sets its own size.'); });
  test('nobody can be tapped where they stood before the town was drawn anew', async ({ page }) => {
    const srv = await open(); srv.inside.loop.pause();
    try {
      const s = planned(), all = Object.values(s.characters), a = all[0]!, card = page.getByRole('region', { name: a.name }); s.tick = 36_000; s.creatures = {};
      all.forEach((c, i) => { c.pos = { x: 70 + i, y: 30 }; }); a.pos = { x: 48, y: 50 }; srv.inside.loop.load(cloneState(s)); await wholeTown(page, srv.port); await expect.poll(async () => (await signsOf(page)).length).toBe(3);
      // The names stand at corners whose places on the map are known, so any other place can be worked out.
      const by = Object.fromEntries((await signsOf(page)).map(n => [n.of, { x: n.x + n.w * 0.3, y: n.y }])), wide = (by.homes!.x - by.square!.x) / 13, high = (by.farms!.y - by.square!.y) / 11;
      const box = (await page.locator('#game canvas').boundingBox())!, at = [box.x + by.square!.x + 6.5 * wide, box.y + by.square!.y - 3.5 * high - 18 * wide / 48] as const;
      await expect(async () => { await page.mouse.click(...at); await expect(card).toBeVisible({ timeout: 500 }); }).toPass({ timeout: 8000 }); await page.getByRole('button', { name: 'Stop following' }).click(); await expect(card).toHaveCount(0);
      const next = cloneState(s); next.tick += 10; next.characters[a.id]!.pos = { x: 66, y: 33 }; srv.inside.loop.load(next); await expect(page.locator('body')).toHaveAttribute('data-tick', String(next.tick)); await page.waitForTimeout(500);
      await page.mouse.click(...at); await page.waitForTimeout(700); await expect(page.getByRole('button', { name: 'Stop following' })).toHaveCount(0);
    } finally { await srv.close(); }
  });
  test('ground that is moved keeps its one name, for whoever was watching and whoever comes later, even with a corner in the water', async ({ page, context }) => {
    const srv = await open(), state = srv.inside.loop.state; srv.inside.loop.pause();
    try {
      const s = planned(), far = s.plan!.areas.homes!; s.plan!.areas = { homes: { ...far, x: 39, y: 45, w: 9, h: 8 } }; s.terrain[53 * s.width + 57] = 'water';
      srv.inside.loop.load(s); await wholeTown(page, srv.port); await expect.poll(async () => (await signsOf(page)).length).toBe(1); srv.inside.loop.resume();
      let before = (await signsOf(page))[0]!.x;
      for (const x of [48, 39, 48, 57]) {
        state.plan!.areas = { homes: { ...far, x, y: 45, w: 9, h: 8 } }; await expect.poll(async () => { const all = await signsOf(page); return all.length === 1 && Math.abs(all[0]!.x - before) > 50; }, `moved to ${x}`).toBe(true);
        const later = await context.newPage(); await wholeTown(later, srv.port); await expect.poll(() => signsOf(later), `seen by whoever comes later, at ${x}`).toEqual(await signsOf(page)); await later.close(); before = (await signsOf(page))[0]!.x;
      }
    } finally { await srv.close(); }
  });
});
