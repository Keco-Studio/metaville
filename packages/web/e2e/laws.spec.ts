import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import type { Law, ServerMessage } from '@metaville/shared';
import { LAWS_PORT } from '../../../playwright.config';

test.use({ baseURL: `http://127.0.0.1:${LAWS_PORT}` });
const town = async (page: Page) => { await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); await page.getByRole('button', { name: 'Whole town' }).click(); };
const coming = (page: Page) => page.getByRole('region', { name: 'Coming changes' });

test('a coming law shows its title, reason and time left', async ({ page }) => {
  await town(page); const box = coming(page);
  await expect(box).toContainText('A higher market fee'); await expect(box).toContainText('The treasury is empty.'); await expect(box).toContainText('in 6 days'); await expect(box).toContainText('1 for, 1 against'); await expect(box).toContainText('A flood');
  expect(await page.evaluate(() => { const p = document.getElementById('panel')!; return p.scrollWidth <= p.clientWidth && document.documentElement.scrollWidth <= innerWidth; })).toBe(true);
});
test('a law with markup in its title shows it as plain text', async ({ page }) => {
  let say: (m: ServerMessage) => void = () => {}; await page.routeWebSocket(/\/ws$/, ws => { ws.connectToServer().onMessage(m => { if (!String(m).startsWith('{"t":"laws"')) ws.send(m); }); say = m => ws.send(JSON.stringify(m)); });
  await town(page); const law = { id: 'l9', title: '<img src=x onerror=alert(1)>', reason: '<b>bold</b>', changes: [], petitions: [], effectTick: 1e9, major: false } as unknown as Law;
  say({ t: 'laws', laws: [law], weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: [] });
  await expect(coming(page)).toContainText('<img src=x'); await expect(coming(page)).toContainText('<b>bold</b>'); await expect(coming(page).locator('img, b')).toHaveCount(0);
  say({ t: 'laws', laws: [], weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: [] }); await expect(coming(page)).toBeHidden();
  const box = page.getByRole('region', { name: 'Who decides' }); await expect(box).toBeHidden(); const id = (await page.getByRole('button', { name: 'Tobin' }).getAttribute('data-id'))!;
  say({ t: 'laws', laws: [], weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: [], offices: [{ name: '<b>Planner</b>', holders: [id], until: 1e9, votes: [[id, 3]] }] }); await expect(box).toContainText('<b>Planner</b>: Tobin'); await expect(box).toContainText('3 for Tobin');
  say({ t: 'laws', laws: [], weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: [], offices: [] }); await expect(box).toBeHidden();
});
test('the picture survives new land and new creatures arriving while watching', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); let first: Extract<ServerMessage, { t: 'world' }> | null = null, say: (m: ServerMessage) => void = () => {};
  await page.routeWebSocket(/\/ws$/, ws => { say = m => ws.send(JSON.stringify(m)); ws.connectToServer().onMessage(m => { const x = JSON.parse(typeof m === 'string' ? m : gunzipSync(m).toString()) as ServerMessage; if (x.t === 'world') first ??= x; ws.send(m); }); });
  await town(page); const w = first!, wide = w.width + 48, me = w.characters[0]!;
  const terrain = Array.from({ length: wide * w.height }, (_, i) => (i % wide < w.width ? w.terrain[Math.floor(i / wide) * w.width + (i % wide)]! : 'tall_grass' as const)), at = (n: number) => ({ x: me.pos.x + n, y: me.pos.y });
  say({ ...w, width: wide, terrain, looks: { nodes: { glowcap: { shape: 'mushroom', colour: '#d04a3c', accent: '#ffe08a' } }, species: { drake: { shape: 'winged', colour: '#2c8288', accent: '#f1ab38' } } }, nodes: [...w.nodes, { id: 'n9001', kind: 'glowcap', pos: at(1), amount: 5, ownerId: null }], creatures: [{ id: 'a9001', species: 'drake', pos: at(-1), ownerId: null }, { id: 'a9002', species: 'nobody_knows', pos: at(2), ownerId: null }] });
  const t = Number(await page.locator('body').getAttribute('data-tick')); await expect.poll(async () => Number(await page.locator('body').getAttribute('data-tick'))).toBeGreaterThan(t + 5);
  await page.getByRole('button', { name: /^Follow / }).or(page.getByRole('button', { name: 'Hide panel' })).first().click(); await expect(page.locator('#game canvas')).toBeVisible(); expect(errors).toEqual([]);
});
