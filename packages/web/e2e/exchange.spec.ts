import { expect, test, type WebSocketRoute } from '@playwright/test';

test('whoever watches sees what is sold change hands', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  let line!: WebSocketRoute;
  await page.routeWebSocket(/\/ws$/, ws => { line = ws; const up = ws.connectToServer(); up.onMessage(m => ws.send(m)); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/);
  const tick = Number(await body.getAttribute('data-tick'));
  line.send(JSON.stringify({ t: 'events', events: [{ tick, type: 'item_sold', actorId: 'c1', targetId: 'c2', data: { item: 'medicine', qty: 1, total: 20 } }] }));
  await expect(body).toHaveAttribute('data-passing', /medicine.*coin/);
  await expect(body).toHaveAttribute('data-passing', '', { timeout: 15_000 });
  expect(errors).toEqual([]);
});
