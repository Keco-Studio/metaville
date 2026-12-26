import { expect, test } from '@playwright/test';
import { WORK_PORT } from '../../../playwright.config';

test('a building opens while someone works in it, and a home while you watch its sleeper', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${WORK_PORT}`);
  const body = page.locator('body'), open = async (): Promise<string[]> => ((await body.getAttribute('data-rooms')) ?? '').split(' ').filter(Boolean);
  // Every workplace is busy. Nobody is watching the sleeper, whose house stays shut.
  await expect.poll(async () => (await open()).length, { timeout: 20_000 }).toBe(5);
  const work = await open();
  await page.getByRole('button', { name: 'Whole town' }).click();
  await expect.poll(async () => (await open()).length).toBeLessThan(2);
  await page.getByRole('button', { name: 'Sela' }).click();
  await expect.poll(async () => (await open()).filter(id => !work.includes(id)).length).toBe(1);
  expect(errors).toEqual([]);
});
