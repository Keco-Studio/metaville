import type { Pos, ServerMessage } from '@metaville/shared';
import { expect } from '@playwright/test';
import { sendRobin, test } from './join-town';

test('an owner can take control, move, eat and hand back while someone watches', async ({ page, browser, town }, info) => {
  test.setTimeout(90_000);
  let position: Pos | undefined;
  page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
    if (typeof payload !== 'string') return;
    const m = JSON.parse(payload) as ServerMessage;
    if (m.t === 'frame') position = m.characters.find(c => c.id === 'j1')?.pos ?? position;
  }));
  await sendRobin(page, town);
  const watcher = await browser.newPage();
  try {
    await watcher.goto(town.at + '/?watch=j1');
    await expect(watcher.locator('#card')).toContainText('Robin Dale');
    await page.getByRole('link', { name: 'Yours' }).click();
    await page.getByRole('link', { name: 'Take control' }).click();
    // The page itself may take a while to load on a busy computer. Once it has, control comes at once.
    await expect(page.locator('body')).toHaveAttribute('data-status', 'live', { timeout: 20_000 });
    await expect(page.locator('body')).toHaveAttribute('data-controlling', 'j1');
    await expect(watcher.locator('#card')).toContainText('Played by a person');

    // The town has the whole window, and nothing lies on top of what is to be pressed.
    await expect(page.locator('#panel')).toBeHidden();
    const stage = (await page.locator('#stage').boundingBox())!, size = page.viewportSize()!;
    expect([stage.width, stage.height]).toEqual([size.width, size.height]);
    for (const name of ['Return control', 'Actions', 'Walk north', 'Walk west', 'Walk south', 'Walk east']) await page.getByRole('button', { name, exact: true }).click({ trial: true, timeout: 15_000 });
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
