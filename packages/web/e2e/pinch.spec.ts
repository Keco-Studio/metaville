import { expect } from '@playwright/test';
import { sendRobin, test } from './join-town';

test.skip(({ hasTouch }) => !hasTouch, 'Fingers are for phones.');
test('two fingers zoom, and lifting them sends nobody anywhere; one finger still does', async ({ page, town }) => {
  test.setTimeout(80_000);
  const sent: string[] = []; page.on('websocket', s => s.on('framesent', ({ payload }) => { const t = payload.toString(); if (/"move"|"walk"/.test(t)) sent.push(t); }));
  await sendRobin(page, town); await page.getByRole('button', { name: 'Take control' }).click(); const body = page.locator('body'); await expect(body).toHaveAttribute('data-controlling', 'j1'); await page.waitForTimeout(1200);
  const cdp = await page.context().newCDPSession(page), box = (await page.locator('#stage').boundingBox())!, x = Math.round(box.x + box.width * 0.45), y = Math.round(box.y + box.height * 0.6), zoom = async () => Number(await body.getAttribute('data-zoom'));
  const act = async (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number[]) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map((dx, id) => ({ id: id + 1, x: x + dx, y })) }); await page.waitForTimeout(70); };
  const first = await zoom(); await act('touchStart', [0]); await act('touchStart', [0, 55]); for (const d of [66, 80, 96, 105]) await act('touchMove', [0, d]); await act('touchEnd', [0]); await act('touchEnd', []); await page.waitForTimeout(500);
  expect(await zoom()).toBeGreaterThan(first); expect(sent).toEqual([]);
  await act('touchStart', [0]); await act('touchStart', [0, 105]); for (const d of [80, 60, 45]) await act('touchMove', [0, d]); await act('touchEnd', []); await page.waitForTimeout(500); expect(sent).toEqual([]);
  await act('touchStart', [0]); await act('touchEnd', []); await expect.poll(() => sent.length).toBeGreaterThan(0);
});
