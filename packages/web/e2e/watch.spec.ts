import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { ServerMessage } from '@metaville/shared';

type Marked = { sameTab?: boolean };
const body = (page: Page) => page.locator('body');
const tick = async (page: Page): Promise<number> => Number(await body(page).getAttribute('data-tick'));

test('opens on a live close-up', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/');
  await expect(body(page)).toHaveAttribute('data-status', 'live');
  await expect(body(page)).toHaveAttribute('data-view', 'close');
  await expect(body(page)).toHaveAttribute('data-following', /^[cv]\d+$/);
  const t = await tick(page);
  expect(t).toBeGreaterThan(0);
  await expect.poll(() => tick(page)).toBeGreaterThan(t + 5);
  await expect(page.locator('#game canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
test('zooms out and shows the news', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Whole town' }).click();
  await expect(body(page)).toHaveAttribute('data-view', 'town');
  await expect(page.getByRole('list', { name: 'News' })).toBeVisible();
  await expect(page.getByText(/^Day \d+, \d\d:00$/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await expect(body(page)).toHaveAttribute('data-view', 'close');
});
test('follows a person and lets go', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Whole town' }).click();
  await page.getByRole('button', { name: 'Tobin' }).click();
  const card = page.getByRole('region', { name: 'Tobin' });
  await expect(card).toContainText('miller');
  await expect(card).toContainText('coins');
  await expect(card).toContainText('bread');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
});
test('comes back after the server restarts', async ({ page }, info) => {
  const port = 8800 + info.parallelIndex, db = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db');
  const start = (): ChildProcess => spawn(process.execPath, ['--import', 'tsx', 'packages/server/src/run.ts'], {
    env: { ...process.env, METAVILLE_PORT: String(port), METAVILLE_DB: db, METAVILLE_KEY_FILES: 'off', DEEPSEEK_API_KEY: '' }, stdio: 'ignore',
  });
  const stopped = (p: ChildProcess) => new Promise(r => { p.once('exit', r); p.kill('SIGTERM'); });
  let server = start();
  try {
    await expect(async () => { await page.goto(`http://127.0.0.1:${port}/`); }).toPass();
    await expect(body(page)).toHaveAttribute('data-status', 'live');
    await page.evaluate(() => { (window as Marked).sameTab = true; });
    await stopped(server);
    await expect(body(page)).toHaveAttribute('data-status', 'reconnecting');
    await expect(page.getByText('Reconnecting')).toBeVisible();
    const t = await tick(page);
    server = start();
    await expect(body(page)).toHaveAttribute('data-status', 'live', { timeout: 10_000 });
    await expect.poll(() => tick(page)).toBeGreaterThan(t);
    expect(await page.evaluate(() => (window as Marked).sameTab)).toBe(true);
  } finally { server.kill('SIGKILL'); }
});

test('notices a connection that has gone quiet', async ({ page }) => {
  let connections = 0, quiet = false;
  await page.routeWebSocket(/\/ws$/, ws => {
    const first = ++connections === 1, server = ws.connectToServer();
    server.onMessage(m => { if (!(first && quiet)) ws.send(m); });
  });
  await page.goto('/');
  await expect(body(page)).toHaveAttribute('data-status', 'live');
  quiet = true;
  await expect(body(page)).toHaveAttribute('data-status', 'reconnecting', { timeout: 9000 });
  await expect(body(page)).toHaveAttribute('data-status', 'live', { timeout: 9000 });
  expect(connections).toBe(2);
});
test('the town fills the space again when the panel closes', async ({ page }) => {
  const fills = () => page.evaluate(() => { const s = document.getElementById('stage')!, c = document.querySelector('#game canvas')!.getBoundingClientRect(); return Math.abs(c.width - s.clientWidth) < 2 && Math.abs(c.height - s.clientHeight) < 2; });
  await page.goto('/');
  await page.getByRole('button', { name: 'Whole town' }).click();
  await page.getByRole('button', { name: 'Tobin' }).click();
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await expect.poll(fills).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
  await expect.poll(fills).toBe(true);
});
test("a person's plan, feelings and past are in their card, and the picture stays in view", async ({ page }) => {
  let say: (m: ServerMessage) => void = () => {}; await page.routeWebSocket(/\/ws$/, ws => { ws.connectToServer().onMessage(m => { if (!String(m).startsWith('{"t":"detail"')) ws.send(m); }); say = m => ws.send(JSON.stringify(m)); });
  await page.goto('/'); await page.getByRole('button', { name: 'Whole town' }).click(); const b = page.getByRole('button', { name: 'Tobin' }), id = (await b.getAttribute('data-id'))!; await b.click();
  const m = (n: number): ServerMessage => ({ t: 'detail', character: { id, name: 'Tobin', job: 'miller', driver: 'ai', status: 'awake', needs: { fed: 50, energy: 50, health: 50 }, items: [], coins: n, skills: {}, goals: ['Be <b>richer</b> than Oren'], thought: 'Hm.' }, plan: ['buy grain', 'go home'], feelings: [{ name: 'Oren', how: 'an enemy' }], diary: ['I bought it all.'], past: [{ tick: 90_000, type: 'item_sold', actorId: id, targetId: id, data: { item: 'flour', qty: 2, total: 9 } }] });
  say(m(7)); const card = page.getByRole('region', { name: 'Tobin' }); for (const x of ['Then: buy grain, go home', 'Wants to be <b>richer</b> than Oren', 'Hm.', 'An enemy of Oren.', '7 coins']) await expect(card).toContainText(x);
  await card.getByText('Their past').click(); await expect(card).toContainText('I bought it all.'); await expect(card).toContainText('2 flour from'); say(m(8)); await expect(card).toContainText('8 coins'); await expect(card.getByText('I bought it all.')).toBeVisible();
  await card.getByRole('button', { name: 'Stop following' }).focus(); await expect(card.getByRole('heading')).toHaveText('Tobin, miller'); const cook = m(9); if (cook.t === 'detail' && cook.character) cook.character.job = 'cook'; say(cook);
  await expect(card.getByRole('heading')).toHaveText('Tobin, cook'); await expect(card.getByRole('button', { name: 'Stop following' })).toBeFocused(); await expect(card.getByText('I bought it all.')).toBeVisible();
  expect(await page.evaluate(() => { const s = document.getElementById('stage')!.getBoundingClientRect(), p = document.getElementById('panel')!; return s.height >= innerHeight * 0.5 && p.scrollWidth <= p.clientWidth; })).toBe(true);
});

test('a page that stood still for a while does not hang up on a line that is well', async ({ page }) => {
  let lines = 0; page.on('websocket', () => { lines++; }); await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-status', 'live', { timeout: 20_000 }); const n = lines;
  await page.evaluate(() => { const until = performance.now() + 6500; while (performance.now() < until); }); await page.waitForTimeout(2500);
  expect(lines).toBe(n); await expect(page.locator('body')).toHaveAttribute('data-status', 'live');
});
test('on a phone, whoever is tapped far down the page is shown, and not left above the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 }); await page.goto('/'); await page.getByRole('button', { name: 'Whole town' }).click();
  // A long box above the names, as when there is a plan for the town.
  await page.getByRole('button', { name: 'Tobin', exact: true }).waitFor(); await page.locator('#people').evaluate(e => { const box = document.createElement('div'); box.style.height = '900px'; e.closest('section')!.before(box); });
  await page.getByRole('button', { name: 'Tobin', exact: true }).click(); await expect(page.getByRole('button', { name: 'Stop following' })).toBeInViewport({ ratio: 1 });
});
test('on a phone, the way back from a person is in sight at once', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 }); await page.goto('/');
  await page.getByRole('button', { name: 'Whole town' }).click(); await page.getByRole('button', { name: 'Tobin', exact: true }).click();
  const back = page.getByRole('button', { name: 'Stop following' }); await expect(back).toBeInViewport({ ratio: 1 });
  await back.click(); await expect(page.getByRole('region', { name: 'Tobin' })).toHaveCount(0); await expect(page.getByRole('tab', { name: 'Prices' })).toBeVisible();
});
test('on a phone, whoever is tapped is shown wherever on the screen their name was', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 }); await page.goto('/'); await page.getByRole('button', { name: 'Whole town' }).click();
  const tobin = page.getByRole('button', { name: 'Tobin', exact: true }), back = page.getByRole('button', { name: 'Stop following' }), panel = page.locator('#panel'), seen = new Set<number>(); await tobin.waitFor();
  // The plan of the town above the names, and room below them, so that a name can be anywhere in the panel. Only the panel scrolls.
  await page.locator('#people').evaluate(e => { const s = e.closest('section')!; for (const [px, where] of [[300, 'before'], [700, 'after']] as const) { const box = document.createElement('div'); box.style.cssText = `flex:none;height:${px}px`; s[where](box); } });
  for (const y of [70, 110, 150, 190, 230, 260]) {
    const at = await tobin.evaluate((e, y) => { const p = document.querySelector('#panel')!; p.scrollTop += e.getBoundingClientRect().top - p.getBoundingClientRect().top - y; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, y);
    seen.add(Math.round(at.y)); await page.mouse.click(at.x, at.y); await expect(back, `tapped at ${y}`).toBeVisible(); await page.waitForTimeout(300);
    const [b, p] = [(await back.boundingBox())!, (await panel.boundingBox())!]; expect(b.y, `tapped at ${y}`).toBeGreaterThanOrEqual(p.y); expect(b.y + b.height, `tapped at ${y}`).toBeLessThanOrEqual(p.y + p.height);
    // The tabs stay at the top of the panel, so no name can be tapped higher than that. The card stays where the reader moves it to while the numbers change.
    if (y === 110) { await panel.evaluate(e => { e.scrollTop = 150; }); await page.waitForTimeout(700); expect(await panel.evaluate(e => e.scrollTop)).toBeGreaterThan(100); await panel.evaluate(e => { e.scrollTop = 0; }); }
    const again = (await back.boundingBox())!; await page.mouse.click(again.x + 20, again.y + 20); await expect(back).toHaveCount(0);
  }
  expect(seen.size).toBe(6);
});
