import type { Pos, ServerMessage } from '@metaville/shared';
import { expect, type Page } from '@playwright/test';
import { test, type Town } from './join-town';

async function join(page: Page, town: Town): Promise<void> {
  const email = 'driver@example.com';
  await page.goto(town.at + '/signin.html');
  await page.getByLabel('Your email address').fill(email);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByRole('status')).toContainText('Look in your mail');
  await page.goto(town.link(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Robin Dale');
  await page.getByRole('radio', { name: 'Blond' }).check();
  await page.getByLabel('Job').selectOption('baker');
  await page.getByLabel('What are they like?').fill('Curious and always early');
  await page.getByLabel('First goal').fill('Learn to bake');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('DeepSeek key').fill('sk-fake-key-for-controls');
  await page.getByLabel(/may try this key/).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/I have read this/).check();
  await page.getByRole('button', { name: 'Send them' }).click();
  await expect(page).toHaveURL(/watch=j1/);
}

test('an owner can take control, move, eat and hand back while someone watches', async ({ page, browser, town }, info) => {
  let position: Pos | undefined;
  page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
    if (typeof payload !== 'string') return;
    const m = JSON.parse(payload) as ServerMessage;
    if (m.t === 'frame') position = m.characters.find(c => c.id === 'j1')?.pos ?? position;
  }));
  await join(page, town);
  const watcher = await browser.newPage();
  try {
    await watcher.goto(town.at + '/?watch=j1');
    await expect(watcher.locator('#card')).toContainText('Robin Dale');
    await page.getByRole('link', { name: 'Yours' }).click();
    await page.getByRole('link', { name: 'Take control' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-controlling', 'j1');
    await expect(watcher.locator('#card')).toContainText('Played by a person');

    // The town has the whole window, and nothing lies on top of what is to be pressed.
    await expect(page.locator('#panel')).toBeHidden();
    const stage = (await page.locator('#stage').boundingBox())!, size = page.viewportSize()!;
    expect([stage.width, stage.height]).toEqual([size.width, size.height]);
    for (const name of ['Return control', 'Actions', 'Walk north', 'Walk west', 'Walk south', 'Walk east']) await page.getByRole('button', { name, exact: true }).click({ trial: true, timeout: 3000 });
    await expect.poll(() => position).toBeDefined();
    const before = position;
    if (info.project.name === 'phone') await page.getByRole('button', { name: 'Walk east' }).tap();
    else {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Space');
    }
    await expect.poll(() => position).not.toEqual(before);
    const actions = page.locator('#actions');
    if (!await page.getByRole('dialog', { name: 'Actions' }).isVisible()) await actions.click();
    const menu = page.getByRole('dialog', { name: 'Actions' });
    await expect(menu).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('menu.png') });
    await menu.getByLabel('Actions').selectOption('bag');
    await menu.getByRole('button', { name: 'Eat Bread' }).click();
    // Eating takes five seconds.
    await expect(page.locator('#control-bar')).toContainText('4 bread', { timeout: 15_000 });
    await page.screenshot({ path: info.outputPath('driving.png') });
    await watcher.screenshot({ path: info.outputPath('watching.png') });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Return control' })).toBeVisible();
    await page.getByRole('button', { name: 'Return control' }).click();
    await expect(watcher.locator('#card')).not.toContainText('Played by a person');
    await expect(watcher.locator('#card')).toContainText('4 bread');
  } finally { await watcher.close(); }
});
