import type { Pos, ServerMessage } from '@metaville/shared';
import { expect, type Page } from '@playwright/test';
import { sendRobin, test } from './join-town';

const follow = (page: Page) => { const seen: { pos?: Pos; said: string[]; sent: string[] } = { said: [], sent: [] }; page.on('websocket', s => { s.on('framesent', ({ payload }) => seen.sent.push(String(payload))); s.on('framereceived', ({ payload }) => { if (typeof payload !== 'string') return; const m = JSON.parse(payload) as ServerMessage; if (m.t === 'frame') seen.pos = m.characters.find(c => c.id === 'j1')?.pos ?? seen.pos; if (m.t === 'control') seen.said.push(m.state); }); }); return seen; };

test('a tap on the ground walks there, and a held key stops when the window is left', async ({ page, town }, info) => {
  const seen = follow(page); await sendRobin(page, town); await page.getByRole('button', { name: 'Take control' }).click(); await expect(page.locator('#control-bar')).toBeVisible(); await expect.poll(() => seen.pos).toBeDefined();
  const from = seen.pos!, stage = (await page.locator('#stage').boundingBox())!, at = { x: stage.x + stage.width / 2, y: stage.y + stage.height * 0.62 };
  if (info.project.name === 'phone') await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
  await expect.poll(() => seen.sent.some(m => m.includes('"move"'))).toBe(true); await expect.poll(() => seen.pos).not.toEqual(from);
  if (info.project.name === 'phone') return;
  await page.keyboard.down('KeyD'); await expect.poll(() => seen.sent.at(-1)).toContain('"right"'); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await expect.poll(() => seen.sent.at(-1)).toContain('"dir":null'); const n = seen.sent.length; await page.waitForTimeout(1500); expect(seen.sent.slice(n)).toEqual([]);
});

test('a line that falls silent comes back with control, and a second window is told it is taken', async ({ page, context, town }) => {
  let silent = false, lines = 0;
  // The first line goes quiet both ways, while the server still believes in it.
  await page.routeWebSocket(/\/ws$/, ws => { const mine = ++lines, server = ws.connectToServer(), dead = () => silent && mine === lines0; ws.onMessage(m => { if (!dead()) server.send(m); }); server.onMessage(m => { if (!dead()) ws.send(m); }); ws.onClose(() => { if (!silent) void server.close(); }); });
  let lines0 = 0; await sendRobin(page, town); await page.getByRole('button', { name: 'Take control' }).click(); await expect(page.locator('#control-bar')).toBeVisible();
  // A long notice does not lie over the arrows.
  const free = await page.evaluate(() => { const n = document.getElementById('control-status')!, was = [n.hidden, n.textContent] as const; n.hidden = false; n.textContent = 'That is not what your home needs next. Look at Nearby again.'; const all = [...document.querySelectorAll('#pad button')].map(b => { const r = b.getBoundingClientRect(), m = n.getBoundingClientRect(); return m.bottom <= r.top && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }); n.hidden = was[0]; n.textContent = was[1]; return all; });
  expect(free).toEqual([true, true, true, true]);
  lines0 = lines; silent = true; await expect(page.locator('body')).toHaveAttribute('data-status', 'reconnecting', { timeout: 10_000 }); await expect(page.locator('body')).toHaveAttribute('data-status', 'live', { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Return control' })).toBeVisible(); await expect(page.locator('body')).toHaveAttribute('data-controlling', 'j1');
  const other = await context.newPage(); await other.goto(town.at + '/?watch=j1'); await other.getByRole('button', { name: 'Take control' }).click(); await expect(other.locator('#control-status')).toContainText(/another window/i); await expect(page.getByRole('button', { name: 'Return control' })).toBeVisible();
});

test('taking control again from your own page works after the last turn has run out', async ({ page, town }) => {
  test.setTimeout(90_000); await sendRobin(page, town); const body = page.locator('body');
  await page.getByRole('button', { name: 'Take control' }).click(); await expect(body).toHaveAttribute('data-controlling', 'j1');
  // The line closes with the page. The town waits 15 seconds for it to come back.
  await page.goto(town.at + '/me.html'); await expect(page.getByRole('link', { name: 'Take control' })).toBeVisible(); await page.waitForTimeout(17_000);
  await page.getByRole('link', { name: 'Take control' }).click(); await expect(body).toHaveAttribute('data-status', 'live', { timeout: 20_000 }); await expect(body).toHaveAttribute('data-controlling', 'j1');
});

test('the time left before control ends is right, whatever the clock of the visitor says', async ({ page, town }) => {
  // Four and a half minutes fast: without care the page would say that control is about to end.
  await page.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() + 270_000; });
  await sendRobin(page, town); await page.getByRole('button', { name: 'Take control' }).click(); await expect(page.locator('#control-bar')).toBeVisible(); await page.waitForTimeout(2500);
  await expect(page.locator('#control-idle')).toBeEmpty();
});
