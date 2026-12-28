import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
test('on a phone the whole town is in view, sharp, and a close look is as before', async ({ page }) => {
  await page.goto('/'); const body = page.locator('body'), canvas = page.locator('#game canvas'); await expect(body).toHaveAttribute('data-status', 'live');
  const sizes = () => canvas.evaluate((c: HTMLCanvasElement) => { const r = c.getBoundingClientRect(), s = document.querySelector('#stage')!.getBoundingClientRect(); return { dots: Math.round(c.width / s.width * 10) / 10, wide: Math.round(r.width - s.width), high: Math.round(r.height - s.height) }; });
  await page.getByRole('button', { name: 'Whole town' }).click(); await expect(body).toHaveAttribute('data-whole', ''); await expect.poll(sizes).toEqual({ dots: 3, wide: 0, high: 0 });
  // Turned on its side, and back.
  await page.setViewportSize({ width: 844, height: 390 }); await expect.poll(sizes).toMatchObject({ wide: 0, high: 0 }); await page.setViewportSize({ width: 390, height: 844 }); await expect.poll(sizes).toEqual({ dots: 3, wide: 0, high: 0 });
  await page.getByRole('button', { name: 'Hide panel' }).click(); await page.getByRole('button', { name: /^Follow / }).click(); await expect(body).not.toHaveAttribute('data-whole'); await expect.poll(sizes).toEqual({ dots: 1, wide: 0, high: 0 });
});
