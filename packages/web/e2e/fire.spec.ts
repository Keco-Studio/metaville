import { gunzipSync } from 'node:zlib';
import { expect, test, type WebSocketRoute } from '@playwright/test';

test('whoever cooks at a hut stands at the fire that burns before it, and steps away from it afterwards', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  type Person = { id: string; pos: { x: number; y: number }; doing: string }; type Message = { t: string; characters?: Person[]; buildings?: { id: string; kind: string; pos: { x: number; y: number }; fire?: number }[]; sizes?: Record<string, object> };
  // One house of the town is a hut with a fire, and somebody bakes before it, at the far end of its front.
  let hut = '', at = { x: 0, y: 0 }, cook = '', cooks = true, line!: WebSocketRoute; let person: Person | undefined;
  const told = (m: string): string => {
    const x = JSON.parse(m) as Message; if (x.sizes) x.sizes.hut = { name: 'Hut', w: 3, h: 3 };
    for (const b of x.buildings ?? []) { if (!hut && b.kind === 'house') { hut = b.id; at = { x: b.pos.x, y: b.pos.y + 3 }; } if (b.id === hut) { b.kind = 'hut'; b.fire = 1; } }
    if (x.characters) { cook ||= x.characters[0]!.id; for (const c of x.characters) if (c.id === cook) Object.assign(c, { pos: at, status: 'awake', indoors: undefined, talks: undefined }, cooks ? { doing: 'baking bread over the fire at home', atFire: hut, making: { item: 'bread', part: 1, stock: 0 } } : { doing: 'thinking', atFire: undefined, making: undefined }); person = x.characters.find(c => c.id === cook) ?? person; }
    return JSON.stringify(x);
  };
  await page.routeWebSocket(/\/ws$/, ws => { line = ws; const up = ws.connectToServer(); up.onMessage(m => ws.send(told(typeof m === 'string' ? m : gunzipSync(m).toString()))); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/);
  await expect(body).toHaveAttribute('data-hearths', '1'); await expect(body).toHaveAttribute('data-cooking', cook);
  cooks = false; line.send(told(JSON.stringify({ t: 'frame', tick: Number(await body.getAttribute('data-tick')), characters: [person], creatures: [] }))); await expect(body).toHaveAttribute('data-cooking', '', { timeout: 20_000 });
  expect(errors).toEqual([]);
});
