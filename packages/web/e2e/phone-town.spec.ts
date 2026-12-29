import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
test('on a phone the whole town is in view, sharp, and a close look is as before', async ({ page }) => {
  await page.goto('/'); const body = page.locator('body'), canvas = page.locator('#game canvas'); await expect(body).toHaveAttribute('data-status', 'live');
  const sizes = () => canvas.evaluate((c: HTMLCanvasElement) => { const r = c.getBoundingClientRect(), s = document.querySelector('#stage')!.getBoundingClientRect(); return { dots: Math.round(c.width / s.width * 10) / 10, /* Whole pixels too many or, below nothing, a gap. */ wide: Math.floor(r.width - s.width + 0.01), high: Math.floor(r.height - s.height + 0.01) }; });
  await page.getByRole('button', { name: 'Whole town' }).click(); await expect(body).toHaveAttribute('data-whole', ''); await expect.poll(sizes).toEqual({ dots: 3, wide: 0, high: 0 });
  // Turned on its side, and back.
  await page.setViewportSize({ width: 844, height: 390 }); await expect.poll(sizes).toMatchObject({ wide: 0, high: 0 }); await page.setViewportSize({ width: 390, height: 844 }); await expect.poll(sizes).toEqual({ dots: 3, wide: 0, high: 0 });
  await page.getByRole('button', { name: 'Hide panel' }).click(); await page.getByRole('button', { name: /^Follow / }).click(); await expect(body).not.toHaveAttribute('data-whole'); await expect.poll(sizes).toEqual({ dots: 1, wide: 0, high: 0 });
  // The frame may be any height, not only a whole one.
  await page.addStyleTag({ content: '#stage { height: 400.4px !important; }' }); await expect.poll(() => canvas.evaluate(() => document.querySelector('#stage')!.getBoundingClientRect().height % 1)).toBeGreaterThan(0); await expect.poll(sizes).toEqual({ dots: 1, wide: 0, high: 0 });
});
test.describe('on a screen with an odd number of dots', () => {
  test.use({ deviceScaleFactor: 2.625 });
  test('the picture does not grow by going out and in again', async ({ page }) => {
    await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-status', 'live'); await page.addStyleTag({ content: '#stage { height: 400.4px !important; }' });
    const wide = () => page.evaluate(() => { const r = document.querySelector('#game canvas')!.getBoundingClientRect(), s = document.querySelector('#stage')!.getBoundingClientRect(); return Math.max(r.width - s.width, r.height - s.height); });
    for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'Whole town' }).click(); await expect(body).toHaveAttribute('data-whole', ''); await page.locator('#people button').first().click(); await page.getByRole('button', { name: /^Follow / }).click(); await expect(body).not.toHaveAttribute('data-whole'); }
    await expect.poll(wide).toBeLessThan(1); expect(await wide()).toBeGreaterThan(-0.01);
  });
  test('nothing of the whole town is cut off at the edge, however high the screen is', async ({ page }) => {
    await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-status', 'live'); await page.getByRole('button', { name: 'Whole town' }).click(); await expect(body).toHaveAttribute('data-whole', '');
    const over = () => page.evaluate(() => { const r = document.querySelector('#game canvas')!.getBoundingClientRect(), s = document.querySelector('#stage')!.getBoundingClientRect(); return { high: r.height - s.height, wide: r.width - s.width }; });
    for (const height of [852, 791, 817, 799, 821, 844]) { await page.setViewportSize({ width: 390, height }); await expect.poll(async () => { const o = await over(); return Math.max(o.high, o.wide) < 0.5 && Math.min(o.high, o.wide) > -0.01; }, `${height}`).toBe(true); }
  });
});
