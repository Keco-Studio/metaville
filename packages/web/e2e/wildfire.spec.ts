import { gunzipSync } from 'node:zlib';
import { expect, test, type WebSocketRoute } from '@playwright/test';

test('a wildfire is seen to burn where the trees were', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  let line!: WebSocketRoute;
  // Three trees are gone already when the page hears of the fire.
  const felled = (m: string): string => { const x = JSON.parse(m) as { t: string; nodes?: { kind: string; amount: number }[] }; if (!x.nodes) return m; x.nodes.filter(n => n.kind === 'tree').forEach((n, i) => { n.amount = i < 3 ? 0 : 5; }); return JSON.stringify(x); };
  await page.routeWebSocket(/\/ws$/, ws => { line = ws; const up = ws.connectToServer(); up.onMessage(m => ws.send(felled(typeof m === 'string' ? m : gunzipSync(m).toString()))); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/); await expect(body).toHaveAttribute('data-fires', '0');
  line.send(JSON.stringify({ t: 'events', events: [{ tick: Number(await body.getAttribute('data-tick')), type: 'disaster_struck', data: { disaster: 'wildfire' } }] }));
  await expect(body).toHaveAttribute('data-fires', '3');
  expect(errors).toEqual([]);
});
