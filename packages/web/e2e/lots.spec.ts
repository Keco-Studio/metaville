import { expect } from '@playwright/test';
import { sendRobin, test } from './join-town';

test.use({ busy: true, pairs: true });
test('where the law lets nobody buy a single one, the menu begins with two and says why one will not do', async ({ page, town }) => {
  test.setTimeout(120_000); await sendRobin(page, town); await page.goto(town.at + '/?watch=j1');
  const bar = page.locator('#control-bar'), menu = page.getByRole('dialog', { name: 'Actions' }); await page.getByRole('button', { name: 'Take control' }).click(); await expect(bar).toBeVisible();
  const market = async (name: RegExp) => { await page.locator('#actions').click({ timeout: 5_000 }); await menu.getByLabel('Actions').selectOption('market'); await menu.getByRole('button', { name, disabled: false }).first().click({ timeout: 5_000 }); };
  await market(/^Walk to the market/); await expect(async () => { if (await menu.isVisible()) await menu.getByRole('button', { name: 'Close' }).click(); await market(/^Buy Berries/); }).toPass({ timeout: 60_000 });
  const qty = menu.getByLabel('Quantity'); await expect(qty).toHaveValue('2'); await qty.fill('1'); await menu.getByRole('button', { name: 'Do it' }).click(); await expect(menu).toBeVisible(); expect(await qty.evaluate(e => (e as HTMLInputElement).validity.valid)).toBe(false);
  await qty.fill('2'); await menu.getByRole('button', { name: 'Do it' }).click(); await expect(menu).toBeHidden(); await expect(bar).toContainText('2 berries', { timeout: 20_000 });
});
