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

test('what is put into a home, and what breaks there, is seen at once', async ({ page }) => {
  await page.goto(`http://127.0.0.1:${WORK_PORT}`); await page.getByRole('button', { name: 'Whole town' }).click(); await page.getByRole('button', { name: 'Sela' }).click();
  // Her home gets three pieces and loses the drawers, over and over, while nothing else about the house changes.
  const looks = async (): Promise<string> => (await page.locator('body').getAttribute('data-looks')) ?? '';
  for (let round = 0; round < 2; round++) { await expect.poll(looks, { timeout: 15_000 }).toMatch(/room-house\S*-p012\b/); await expect.poll(looks, { timeout: 15_000 }).toMatch(/room-house\S*-p02\b/); }
});
