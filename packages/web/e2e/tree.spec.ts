import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

test('whoever cuts a tree from behind is drawn beside it, where they can be seen', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  type Message = { characters?: { id: string }[]; nodes?: { id: string; kind: string; amount: number; pos: { x: number; y: number } }[] }; let tree: NonNullable<Message['nodes']>[number] | undefined, who = '';
  const told = (m: string): string => {
    const x = JSON.parse(m) as Message; tree ??= x.nodes?.find(n => n.kind === 'tree' && n.amount > 0);
    if (tree && x.characters) { who ||= x.characters[0]!.id; for (const c of x.characters) if (c.id === who) Object.assign(c, { pos: { x: tree.pos.x, y: tree.pos.y - 1 }, status: 'awake', indoors: undefined, talks: undefined, making: undefined, doing: 'gathering wood', felling: { tree: tree.id, side: 'right' } }); }
    return JSON.stringify(x);
  };
  await page.routeWebSocket(/\/ws$/, ws => { const up = ws.connectToServer(); up.onMessage(m => ws.send(told(typeof m === 'string' ? m : gunzipSync(m).toString()))); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/); expect(tree).toBeDefined();
  await expect(body).toHaveAttribute('data-beside', who); expect(errors).toEqual([]);
});
test('whoever makes a plank by hand has the log before them', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  type Message = { characters?: { id: string }[]; nodes?: { id: string; kind: string; amount: number; pos: { x: number; y: number } }[] }; let tree: NonNullable<Message['nodes']>[number] | undefined, who = '';
  const told = (m: string): string => {
    const x = JSON.parse(m) as Message; tree ??= x.nodes?.find(n => n.kind === 'tree' && n.amount > 0);
    if (tree && x.characters) { who ||= x.characters[0]!.id; for (const c of x.characters) if (c.id === who) Object.assign(c, { pos: { x: tree.pos.x, y: tree.pos.y - 1 }, status: 'awake', indoors: undefined, talks: undefined, felling: undefined, atFire: undefined, making: { item: 'plank', part: 1, stock: 0 }, doing: 'making a plank' }); }
    return JSON.stringify(x);
  };
  await page.routeWebSocket(/\/ws$/, ws => { const up = ws.connectToServer(); up.onMessage(m => ws.send(told(typeof m === 'string' ? m : gunzipSync(m).toString()))); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/); expect(tree).toBeDefined();
  await expect(body).toHaveAttribute('data-pieces', who); expect(errors).toEqual([]);
});
