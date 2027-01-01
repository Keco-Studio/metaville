import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { audit } from '@metaville/sim';
import { startServer, type RunningServer } from '../../server/src/main';

let game: RunningServer;
const origin = () => 'http://127.0.0.1:' + game.port;
const square = () => game.inside.state.willow!;
const button = (page: Page, cmd: string) => page.locator('[data-cmd="' + cmd + '"]:visible').first();
const home = (page: Page) => expect(page.locator('body')).toHaveAttribute('data-square', 'willowbrook');
test.beforeEach(async ({ page }) => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'metaville-square-')), 'world.db');
  game = await startServer({ dbPath, port: 0, residents: 11, seed: 1, land: 'settled', solo: true, willow: true });
  await page.goto(origin());
  await home(page);
});
test.afterEach(async ({ page }) => {
  await page.close();
  await game?.close();
});

test('the five portraits, the mill, the bakery and a sale use the same bag after a reload', async ({ page }) => {
  test.setTimeout(75_000);
  const click = (name: string) => button(page, name).click();
  const bag = page.locator('.bag');
  await click('pause');
  await expect(page.locator('#cast button')).toHaveCount(5);
  await click('person-0');
  await expect(page.locator('.bio h2')).toHaveText('Robin');
  await expect(bag).toContainText('2 Grain');
  await click('take');
  await expect(page.locator('#sheet h2')).toHaveText('Actions');
  await click('job-mill');
  await expect(bag).toContainText('1 Flour', { timeout: 25_000 });
  await click('actions');
  await click('job-bakery');
  await expect(bag).toContainText('2 Bread', { timeout: 25_000 });
  await click('actions');
  await click('job-market');
  const earned = game.inside.state.characters.j1!.coins + 5;
  await click('sell-bread');
  await expect(page.locator('.trader .count')).toHaveText(String(earned), { timeout: 25_000 });
  await click('pause');
  await expect.poll(() => square().paused).toBe(true);
  expect(game.inside.state.characters.j1!.coins).toBe(earned);
  await page.reload();
  await home(page);
  await expect(page.locator('.bio h2')).toHaveText('Robin');
  await expect(bag).toContainText('1 Bread');
  await expect(page.locator('.vitals .count')).toHaveText(String(earned));
  await click('release');
  await expect.poll(() => square().village.control).toBeNull();
  expect(audit(game.inside.state)).toEqual([]);
});

test('take Ivy through the field guide to Riverside and bring her purchases home', async ({ page }) => {
  const click = (name: string) => button(page, name).click();
  const body = page.locator('body');
  await click('pause');
  await click('person-3');
  await click('take');
  await click('job-market');
  const coins = game.inside.state.characters.j4!.coins - 3;
  await click('buy-apple');
  await expect(page.locator('.trader .count')).toHaveText(String(coins), { timeout: 20_000 });
  await click('help');
  await click('route');
  await expect(button(page, 'visit')).toContainText('Travel as Ivy');
  await click('visit');
  await expect(body).toHaveAttribute('data-controlling', 'j4');
  await expect(page.locator('#inventory')).toContainText('3 apple');
  await page.reload();
  await expect(body).toHaveAttribute('data-controlling', 'j4');
  await page.locator('#pause').click();
  await expect(body).toHaveAttribute('data-paused', '');
  await page.locator('#almanac').click();
  await home(page);
  await expect(page.locator('.bio h2')).toHaveText('Ivy');
  await expect(page.locator('.bag')).toContainText('3 Apples');
  await expect(page.locator('.vitals .count')).toHaveText(String(coins));
  expect(square().visitor).toBeNull();
  expect(audit(game.inside.state)).toEqual([]);
});

test('a stale tab cannot replace a newer control choice', async ({ page, context }) => {
  await button(page, 'pause').click();
  await expect.poll(() => square().paused).toBe(true);
  const other = await context.newPage();
  await other.goto(origin());
  await home(other);
  await button(other, 'person-4').click();
  await button(other, 'take').click();
  await expect.poll(() => square().village.control).toBe(4);
  await other.close();
  await button(page, 'person-0').click();
  await button(page, 'take').click();
  await expect(page.getByText('Village paused')).toBeVisible();
  await page.getByText('Reopen village').click();
  await expect(page.locator('.bio h2')).toHaveText('Finn');
  expect(square().village.control).toBe(4);
});

test('a reload while saving keeps the next order and cannot duplicate payment', async ({ page }) => {
  await button(page, 'pause').click();
  await expect.poll(() => square().paused).toBe(true);
  const before = game.inside.state.characters.j1!.coins;
  // The server commits Take control, but the receipt is still in flight
  // when Robin issues the order and the tab reloads.
  let sent!: () => void, release!: () => void;
  const saved = new Promise<void>((done) => {
    sent = done;
  });
  const returning = new Promise<void>((done) => {
    release = done;
  });
  let delayed = false;
  await page.route('**/api/willow', async (route) => {
    if (delayed || route.request().method() !== 'POST') return route.continue();
    delayed = true;
    const response = await route.fetch();
    sent();
    await returning;
    await route.fulfill({ response }).catch(() => {});
  });
  try {
    await button(page, 'person-0').click();
    await button(page, 'take').click();
    await saved;
    await button(page, 'job-market').click();
    await button(page, 'buy-bread').click();
    await page.reload();
  } finally {
    release();
  }
  await home(page);
  await expect(page.locator('.bio h2')).toHaveText('Robin');
  await expect(page.locator('.bag')).toContainText('1 Bread', { timeout: 18_000 });
  await expect.poll(() => game.inside.state.characters.j1!.coins).toBe(before - 5);
  await expect(page.locator('.vitals .count')).toHaveText(String(before - 5));
  expect(audit(game.inside.state)).toEqual([]);
});

test('the traveller can fold the profile, open their bag and let go in Riverside', async ({ page }) => {
  await button(page, 'pause').click();
  await button(page, 'road').click();
  await button(page, 'visit').click();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-controlling', 'j1');
  const profile = page.locator('#traveller');
  await expect(profile).toContainText('Robin');
  await expect(profile).toContainText('Farmer');
  await expect(page.locator('#take')).toHaveText('Let go');
  await page.locator('#fold-profile').click();
  await expect(profile).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#inventory')).toBeHidden();
  await profile.click();
  await expect(profile).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#inventory')).toContainText('2 grain');
  await page.locator('#open-bag').click();
  await expect(page.locator('#control-menu select')).toHaveValue('bag');
  await page.keyboard.press('Escape');
  await page.locator('#tips').click();
  await expect(page.locator('#guidebook')).toContainText('Riverside');
  await page.keyboard.press('Escape');
  await page.locator('#take').click();
  await expect(body).not.toHaveAttribute('data-controlling', 'j1');
  await expect(page.locator('#take')).toHaveText('Take control');
  await page.locator('#take').click();
  await expect(body).toHaveAttribute('data-controlling', 'j1');
  await expect(page.locator('#inventory')).toContainText('2 grain');
  await page.locator('#almanac').click();
  await home(page);
  await expect(page.locator('.bio h2')).toHaveText('Robin');
});

test('the Riverside market keeps the quantity while editing and settles the displayed price once', async ({
  page,
}) => {
  await button(page, 'pause').click();
  await button(page, 'road').click();
  await button(page, 'visit').click();
  await expect(page.locator('body')).toHaveAttribute('data-controlling', 'j1');
  await expect(page.locator('#actions')).toBeEnabled();
  await page.locator('#pause').click();
  await expect(page.locator('body')).toHaveAttribute('data-paused', '');
  const menu = page.locator('#control-menu');
  const market = page.locator('#open-market');
  await market.click();
  const cash = game.inside.state.characters.j1!.coins;
  await expect(menu).toHaveAttribute('data-coins', cash + ' coins');
  const offer = menu.getByRole('button', { name: /^Buy Grain/ }).first();
  await expect(offer).toContainText('2 coins each');
  await menu.locator('li').last().scrollIntoViewIfNeeded();
  await expect(menu.locator('header')).toBeInViewport();
  await page.mouse.click(3, 3);
  await expect(menu).not.toBeVisible();
  await market.click();
  await offer.click();
  const quantity = menu.getByRole('spinbutton', { name: 'Quantity' });
  await quantity.fill('2');
  await page.mouse.click(3, 3);
  await expect(quantity).toHaveValue('2');
  await menu.getByRole('button', { name: 'Do it' }).click();
  await expect(page.locator('#inventory')).toContainText('4 grain', { timeout: 15_000 });
  await expect(page.locator('[data-stat="coins"] em')).toHaveText(String(cash - 4));
  await page.locator('#almanac').click();
  await home(page);
  await expect(page.locator('.bag')).toContainText('4 Grain');
  await expect(page.locator('.vitals .count')).toHaveText(String(cash - 4));
  expect(audit(game.inside.state)).toEqual([]);
});

test('the photo camera exports the 3D scene and gives the controls back in both towns', async ({ page }) => {
  const photo = page.getByRole('dialog', { name: 'Photo mode' });
  const dimensions = () =>
    page
      .locator('#game canvas')
      .evaluate((c: HTMLCanvasElement) => [c.width, c.height, c.clientWidth, c.clientHeight]);
  const picture = async () => {
    const before = await dimensions();
    await expect(photo).toBeVisible();
    const portrait = photo.getByRole('button', { name: 'Frame portrait' });
    await expect(portrait).toBeVisible();
    const lens = photo.getByRole('button', { name: 'Perspective lens' });
    await page.keyboard.press('f');
    await expect(lens).toHaveAttribute('aria-pressed', 'true');
    await portrait.click();
    const views = photo.getByRole('button', { name: 'Next viewpoint' });
    await views.click();
    const caption = photo.getByRole('status');
    await expect(caption).not.toBeEmpty();
    const first = await caption.innerText();
    await page.keyboard.press('v');
    await expect(caption).not.toHaveText(first);
    await expect(caption).not.toBeEmpty();
    await expect(lens).toHaveAttribute('aria-pressed', 'true');
    await photo.getByRole('button', { name: 'Reset framing' }).click();
    await expect(caption).toBeEmpty();
    await expect(lens).toHaveAttribute('aria-pressed', 'false');
    await lens.click();
    await page.keyboard.press('p');
    await expect(photo).toBeVisible();
    await photo.getByRole('button', { name: 'Zoom in' }).click();
    await photo.getByRole('button', { name: 'Turn right' }).click();
    const pending = page.waitForEvent('download');
    await photo.getByRole('button', { name: 'Save photo as PNG' }).click();
    const saved = await pending;
    expect(saved.suggestedFilename()).toMatch(/\.png$/);
    const data = readFileSync(await saved.path());
    expect(data.toString('ascii', 1, 4)).toBe('PNG');
    expect(data.readUInt32BE(16) / data.readUInt32BE(20)).toBeCloseTo(before[2] / before[3], 2);
    expect(data.length).toBeGreaterThan(50000);
    await saved.delete();
    await page.keyboard.press('Escape');
    await expect(photo).not.toBeVisible();
    expect(await dimensions()).toEqual(before);
  };
  await button(page, 'pause').click();
  await button(page, 'person-0').click();
  await button(page, 'help').click();
  await page.locator('.open-photo').click();
  await picture();
  await expect(page.locator('.bio h2')).toHaveText('Robin');
  await expect(page.locator('.bag')).toContainText('2 Grain');
  await button(page, 'road').click();
  await button(page, 'visit').click();
  await expect(page.locator('#actions')).toBeEnabled();
  await page.keyboard.press('c');
  await picture();
  await expect(page.locator('#actions')).toBeEnabled();
  await expect(page.locator('body')).toHaveAttribute('data-controlling', 'j1');
});

test('effects switch live, survive travel and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button(page, 'pause').click();
  await button(page, 'person-0').click();
  await page.keyboard.press('c');
  const open = page.getByRole('button', { name: 'Effects', exact: true });
  await open.click();
  const panel = page.getByRole('region', { name: 'Graphics settings' });
  const reflections = panel.getByRole('switch', { name: 'Planar reflections' });
  const motion = panel.getByRole('switch', { name: 'Motion blur' });
  await expect(panel.getByRole('switch')).toHaveCount(12);
  await expect(motion).toBeDisabled();
  await expect(motion).toHaveAttribute('aria-checked', 'false');
  await expect(reflections).toHaveAttribute('aria-checked', 'true');
  await reflections.click();
  await page.keyboard.press('Escape');
  await expect(open).toBeVisible();
  await expect(panel).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await button(page, 'visit').click();
  await expect(page.locator('#actions')).toBeEnabled();
  await page.keyboard.press('c');
  await page.keyboard.press('g');
  await expect(reflections).toHaveAttribute('aria-checked', 'false');
  await panel.getByRole('button', { name: 'Turn all on' }).click();
  await expect(panel.getByRole('switch', { checked: true })).toHaveCount(11);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(panel.getByRole('switch', { checked: true })).toHaveCount(12);
  await panel.getByRole('button', { name: 'Turn all off' }).click();
  await expect(panel.getByRole('switch', { checked: true })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Turn all on' }).click();
  await page.getByRole('button', { name: 'Exit photo mode' }).click();
  await expect(page.getByRole('dialog', { name: 'Photo mode' })).toBeHidden();
  expect(audit(game.inside.state)).toEqual([]);
});
