import { expect, type Page } from '@playwright/test';
import { sendRobin, test } from './join-town';

test.use({ busy: true });

/** Goes to it with the Tab key alone. */
async function reach(page: Page, name: RegExp): Promise<void> {
  for (let n = 0; n < 60; n++) {
    const here = await page.evaluate(() => { const e = document.activeElement; return e instanceof HTMLButtonElement && e.disabled ? '' : e?.getAttribute('aria-label') ?? (e?.closest('label')?.firstChild?.textContent || e?.textContent || ''); });
    if (name.test(here.trim())) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`${name} cannot be reached with the Tab key`);
}

test('the whole menu works with the keyboard alone on a computer, and with a finger alone on a phone', async ({ page, town }, info) => {
  test.setTimeout(120_000);
  const touch = info.project.name === 'phone', bar = page.locator('#control-bar'), menu = page.getByRole('dialog', { name: 'Actions' });
  await sendRobin(page, town); await page.goto(town.at + '/?watch=j1');
  const press = async (name: RegExp) => { if (touch) return page.getByRole('button', { name }).first().tap(); await reach(page, name); await page.keyboard.press('Enter'); };
  await expect(page.getByRole('button', { name: 'Take control' })).toBeVisible(); await press(/^Take control$/); await expect(bar).toBeVisible();
  /** Opens the menu at a group and presses the first thing that fits. */
  const choose = async (group: 'here' | 'bag' | 'people' | 'market', name: RegExp) => {
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeEnabled();
    if (touch) { await page.locator('#actions').tap(); await menu.getByLabel('Actions').selectOption(group); }
    else { await page.locator('#stage').evaluate(e => (e as HTMLElement).focus()); await page.keyboard.press('Space'); await expect(menu).toBeVisible(); await page.keyboard.type({ here: 'Nearby', bag: 'Bag', people: 'People', market: 'Market' }[group]); }
    await expect(menu.getByLabel('Actions')).toHaveValue(group); await expect(menu.getByRole('button', { name, disabled: false }).first()).toBeVisible({ timeout: 15_000 }); await press(name);
  };
  const send = () => press(/^Do it$/);

  // Its buttons look like the others in the game, not like the browser's own.
  await page.locator('#actions').click(); const look = await menu.locator('li button').first().evaluate(e => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderRadius]; }); expect(look).toEqual(['rgb(255, 250, 240)', '6px']); await menu.getByRole('button', { name: 'Close' }).click();
  await choose('people', /^Accept from /); await expect(bar).toContainText('1 plank', { timeout: 15_000 });
  await choose('people', /^Talk to /); const words = menu.getByLabel('Message'); await expect(words).toBeFocused(); await words.press('ControlOrMeta+a'); await page.keyboard.type('We saw a wasp, dad'); await send(); await expect(page.locator('body')).toHaveAttribute('data-controlling', 'j1');
  await choose('here', /^Gather Berries/); await expect(bar).toContainText(/\d+ berries/, { timeout: 30_000 }); const before = Number(/(\d+) berries/.exec((await bar.textContent())!)![1]);
  await choose('market', /^Walk to the market/); await expect(async () => { await choose('market', /^Buy Berries/); }).toPass({ timeout: 40_000 }); await send(); await expect(bar).toContainText(`${before + 1} berries`, { timeout: 20_000 });
  await choose('market', /^Sell Bread/); await send(); await expect(bar).toContainText('4 bread', { timeout: 20_000 });
  await press(/^Return control$/); await expect(bar).toBeHidden();
});
