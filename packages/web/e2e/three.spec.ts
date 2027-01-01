import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { marketStock } from '@metaville/sim';
import { startServer, type RunningServer } from '../../server/src/main';

// The hosted game is already exercised by the other suites. Each player here
// gets an isolated town and the local game admission/control path.
let game: RunningServer | undefined;
async function open(land: 'settled' | 'wild') {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'metaville-three-')), 'world.db');
  game = await startServer({ port: 0, land, seed: 1, dbPath, solo: true, residents: 11 });
  return 'http://127.0.0.1:' + game.port;
}
test.afterEach(async ({ page }) => {
  await page.close();
  await game?.close();
  game = undefined;
});

test('create a local villager, use a real item, pause and come back', async ({ page }) => {
  const url = await open('settled');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-local', '');
  await expect(body).toHaveAttribute('data-status', 'live');
  await expect(page.locator('#game canvas')).toHaveAccessibleName('Metaville town in 3D');
  await page.locator('#pause').click();
  await expect(body).toHaveAttribute('data-paused', '');
  await page.locator('#speed').click();
  await expect(page.locator('#speed')).toContainText('3×');
  await page.locator('#create').click();
  await page.locator('#new-name').fill('Rowan');
  await page.locator('#new-job').selectOption('fisher');
  await expect(page.locator('#preview')).toHaveAttribute('src', /^data:image/);
  await page.locator('#move-in').click();
  await expect(body).toHaveAttribute('data-controlling', 'j1');
  await expect(body).not.toHaveAttribute('data-paused', '');
  const player = () => game!.inside.state.characters.j1!;
  expect(player().job).toBe('fisher');
  const bread = () => player().items.find((i) => i.item === 'bread')?.qty ?? 0;
  const before = bread();
  expect(before).toBeGreaterThan(0);
  await page.locator('#open-bag').click();
  await page.getByRole('button', { name: /eat bread/i }).click();
  await expect.poll(bread).toBe(before - 1);
  await page.locator('#open-market').click();
  await expect(page.locator('#control-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#take').click();
  await expect(body).not.toHaveAttribute('data-controlling', 'j1');
  await page.locator('#pause').click();
  await expect(body).toHaveAttribute('data-paused', '');
  const tick = game!.tick();
  await page.reload();
  await expect(body).toHaveAttribute('data-paused', '');
  await expect(page.locator('#take')).toBeVisible();
  expect(game!.tick()).toBe(tick);
  await page.locator('#take').click();
  await expect(body).toHaveAttribute('data-controlling', 'j1');
  expect(player().name).toBe('Rowan');
  await page.locator('#pause').click();
  await expect(body).toHaveAttribute('data-paused', '');
  const frozen = game!.tick();
  await page.reload();
  await expect(body).toHaveAttribute('data-paused', '');
  await expect(body).toHaveAttribute('data-controlling', 'j1');
  await expect(page.locator('#inventory')).toContainText(bread() + ' bread');
  await expect(page.locator('#open-bag')).toBeEnabled();
  await page.locator('#open-bag').click();
  await expect(page.locator('.supplies')).toContainText(bread() + ' bread');
  expect(game!.tick()).toBe(frozen);
  expect(errors).toEqual([]);
});

test('the stall lists every live offer and leaves room to follow and zoom', async ({ page }) => {
  await page.goto(await open('settled'));
  await page.locator('#pause').click();
  await expect(page.locator('body')).toHaveAttribute('data-paused', '');
  await page.locator('#market').click();
  const town = game!.inside.state;
  const stall = Object.values(town.buildings).find((b) => b.kind === 'market')!;
  const expected = marketStock(town)[stall.id]!;
  expect(expected.length).toBeGreaterThan(1);
  await expect(page.locator('#stock li')).toHaveText(
    expected.map(({ item, qty }) => qty + ' ' + item.replaceAll('_', ' '))
  );
  const inspector = page.locator('#inspector'),
    back = page.getByRole('button', { name: /^Follow / });
  await expect(back).toBeVisible();
  const box = (await inspector.boundingBox())!,
    left = (await back.boundingBox())!,
    right = (await page.locator('#zoom').boundingBox())!;
  expect(box.x).toBeGreaterThan(left.x + left.width);
  expect(box.x + box.width).toBeLessThan(right.x);
  await expect(page.locator('#prices')).toBeInViewport();
  await page.locator('#prices').click();
  await expect(inspector).toBeHidden();
});

test('a wild local start supports the camera, player and action menu without a built market', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(await open('wild'));
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-status', 'live');
  const zoom = () => body.getAttribute('data-zoom');
  const z = await zoom();
  await page.locator('#nearer').click();
  await expect.poll(zoom).not.toBe(z);
  await page.keyboard.press('e');
  await page.locator('#north').click();
  await page.locator('#create').click();
  await page.locator('#new-name').fill('Robin');
  await page.locator('#new-job').selectOption('woodcutter');
  await page.locator('#move-in').click();
  await expect(body).toHaveAttribute('data-controlling', 'j1');
  await page.locator('#actions').click();
  await expect(page.locator('#control-menu')).toBeVisible();
  expect(game!.inside.state.characters.j1.job).toBe('woodcutter');
  expect(errors).toEqual([]);
});

test('a two-finger turn tracks the compass and stays separate from a tap', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'Use an actual touch viewport.');
  await page.goto(await open('settled'));
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-local', '');
  const dial = page.locator('#north i'),
    angle = () => dial.evaluate((node) => parseFloat(node.style.transform.slice(7)));
  await expect.poll(angle).toBeLessThan(-0.2);
  const z = await body.getAttribute('data-zoom');
  const input = await page.context().newCDPSession(page);
  const contacts = (theta: number) =>
    [0, 1].map((id) => ({
      id: id + 1,
      x: 195 + (id ? 60 : -60) * Math.cos(theta),
      y: 422 + (id ? 60 : -60) * Math.sin(theta),
    }));
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: contacts(0) });
  for (const theta of [0.04, 0.12, 0.24, 0.46, 0.71, 0.85]) {
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: contacts(theta) });
  }
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(angle).toBeGreaterThan(0.55);
  await expect(body).toHaveAttribute('data-zoom', z!);
  await page.locator('#north').tap();
  await expect.poll(angle).toBeLessThan(-0.2);
});
