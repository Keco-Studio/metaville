import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

type Marked = { sameTab?: boolean };
const body = (page: Page) => page.locator('body');
const tick = async (page: Page): Promise<number> => Number(await body(page).getAttribute('data-tick'));

test('opens on a live close-up', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/');
  await expect(body(page)).toHaveAttribute('data-status', 'live');
  await expect(body(page)).toHaveAttribute('data-view', 'close');
  await expect(body(page)).toHaveAttribute('data-following', /^c\d+$/);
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
  await page.getByRole('button', { name: 'Close up' }).click();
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
  await page.getByRole('button', { name: 'Close up' }).click();
  await expect.poll(fills).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
  await expect.poll(fills).toBe(true);
});
