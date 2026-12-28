import { expect, test, type WebSocketRoute } from '@playwright/test';

test('however long the news, the people of the town are in sight, and the same offer twice running is told once', async ({ page }) => {
  let line!: WebSocketRoute;
  await page.routeWebSocket(/\/ws$/, ws => { line = ws; const up = ws.connectToServer(); up.onMessage(m => ws.send(m)); });
  await page.setViewportSize({ width: 1300, height: 800 }); await page.goto('/');
  const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/);
  await page.getByRole('button', { name: 'Whole town' }).click();
  const tick = Number(await body.getAttribute('data-tick')), say = (text: string) => ({ tick, type: 'talked', actorId: 'c1', targetId: 'c2', data: { text } });
  const offer = { tick, type: 'offer_posted', actorId: 'c1', data: { side: 'sell', item: 'grain', qty: 97, unitPrice: 2 } };
  line.send(JSON.stringify({ t: 'events', events: [...Array.from({ length: 18 }, (_, i) => say(`${i} ${'a long story about flour '.repeat(5)}`)), say('Good day'), say('Good day'), offer, offer] }));
  const news = page.locator('#news');
  await expect(news.getByText('97 grain')).toHaveCount(1);
  // What was said stays line by line, so each can be taken back.
  await expect(news.getByText('Good day')).toHaveCount(2);
  for (const b of await page.locator('#people button').all()) await expect(b).toBeInViewport({ ratio: 1 });
});
