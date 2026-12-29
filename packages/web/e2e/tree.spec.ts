import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

test('whoever cuts a tree from behind is drawn beside it, where they can be seen', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  type Message = { characters?: { id: string }[]; nodes?: { id: string; kind: string; amount: number; pos: { x: number; y: number } }[] }; let tree: NonNullable<Message['nodes']>[number] | undefined, who = '';
  const told = (m: string): string => {
    const x = JSON.parse(m) as Message; tree ??= x.nodes?.find(n => n.kind === 'tree' && n.amount > 0);
    if (tree && x.characters) { who ||= x.characters[0]!.id; for (const c of x.characters) if (c.id !== who) Object.assign(c, { felling: undefined }); else Object.assign(c, { pos: { x: tree.pos.x, y: tree.pos.y - 1 }, status: 'awake', indoors: undefined, talks: undefined, making: undefined, doing: 'gathering wood', felling: { tree: tree.id, side: 'right' } }); }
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

test('two who cut one tree stand on either side of it, and stay there when somebody else walks up', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  type Who = { id: string }; type Message = { characters?: Who[]; nodes?: { id: string; kind: string; amount: number; pos: { x: number; y: number } }[] }; let tree: NonNullable<Message['nodes']>[number] | undefined, all: Who[] = [], send: (m: string) => void = () => {}, tick = 0;
  /** One right behind the tree, one at its left, and a third who only passes. */
  const placed = (near: boolean): Who[] => [[0, -1, {}], [-1, 0, { side: 'left' }], [near ? 1 : 5, 0, null]].map(([dx, dy, side], i) => ({ ...all[i]!, pos: { x: tree!.pos.x + (dx as number), y: tree!.pos.y + (dy as number) }, status: 'awake', indoors: undefined, talks: undefined, making: undefined, atFire: undefined, doing: side ? 'gathering wood' : 'resting', felling: side ? { tree: tree!.id, ...(side as object) } : undefined }));
  await page.routeWebSocket(/\/ws$/, ws => { send = m => ws.send(m); const up = ws.connectToServer(); up.onMessage(m => {
    const x = JSON.parse(typeof m === 'string' ? m : gunzipSync(m).toString()) as Message & { t: string; tick?: number }; if (x.nodes) tree ??= x.nodes.find(n => n.kind === 'tree' && n.amount > 0); if (x.tick) tick = x.tick;
    if (x.characters && !all.length && tree) { all = x.characters.slice(0, 3); x.characters = [...placed(false), ...x.characters.slice(3).map(c => ({ ...c, felling: undefined }))]; } else if (x.t === 'frame') return; ws.send(JSON.stringify(x)); }); });
  await page.goto('/'); const body = page.locator('body'); await expect.poll(() => all.length).toBe(3); const [a, b] = all.map(c => c.id), want = [`${b}:left:0`, `${a}:right:0`].sort().join(' ');
  await expect(body).toHaveAttribute('data-sides', want); send(JSON.stringify({ t: 'frame', tick: tick + 1, creatures: [], characters: placed(true) })); await page.waitForTimeout(700); await expect(body).toHaveAttribute('data-sides', want); expect(errors).toEqual([]);
});
test('chips fly from an axe, and none where somebody has only their hands', async ({ page }) => {
  let bare = true;
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  type Message = { characters?: { id: string }[]; nodes?: { id: string; kind: string; amount: number; pos: { x: number; y: number } }[] }; let tree: NonNullable<Message['nodes']>[number] | undefined, who = '';
  const told = (m: string): string => {
    const x = JSON.parse(m) as Message; tree ??= x.nodes?.find(n => n.kind === 'tree' && n.amount > 0);
    if (tree && x.characters) { who ||= x.characters[0]!.id; for (const c of x.characters) if (c.id !== who) Object.assign(c, { felling: undefined }); else Object.assign(c, { pos: { x: tree.pos.x, y: tree.pos.y - 1 }, status: 'awake', indoors: undefined, talks: undefined, making: undefined, doing: 'gathering wood', felling: { tree: tree.id, side: 'right' }, bare: bare || undefined }); }
    return JSON.stringify(x);
  };
  await page.routeWebSocket(/\/ws$/, ws => { const up = ws.connectToServer(); up.onMessage(m => ws.send(told(typeof m === 'string' ? m : gunzipSync(m).toString()))); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/); expect(tree).toBeDefined();
  await expect(body).toHaveAttribute('data-beside', who); await page.waitForTimeout(1500); await expect(body).toHaveAttribute('data-chips', '');
  bare = false; await page.reload(); await expect(body).toHaveAttribute('data-chips', who); expect(errors).toEqual([]);
});
