import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';

const zoomOf = async (page: Page): Promise<number> => Number(await page.locator('body').getAttribute('data-zoom'));
async function open(page: Page): Promise<{ say: (m: object) => void; errors: string[] }> {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); let line!: WebSocketRoute;
  await page.routeWebSocket(/\/ws$/, ws => { line = ws; const up = ws.connectToServer(); up.onMessage(m => ws.send(m)); });
  await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-following', /^[cv]\d+$/); return { say: m => line.send(JSON.stringify(m)), errors };
}
test('scrolling goes out to the whole town and in again, and a name brings one back', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone has no wheel.');
  const { errors } = await open(page), body = page.locator('body'), box = (await page.locator('#stage').boundingBox())!, first = await zoomOf(page); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('button', { name: 'Close up' })).toHaveCount(0);
  await page.mouse.wheel(0, -120); await expect.poll(() => zoomOf(page)).toBeGreaterThan(first); await expect(page.getByRole('button', { name: /^Follow / })).toBeHidden();
  for (let i = 0; i < 7; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(200); } await expect(body).toHaveAttribute('data-whole', ''); const far = await zoomOf(page); expect(far).toBeLessThan(first);
  // In again where the pointer is, and the picture stays there.
  await page.mouse.move(box.x + 200, box.y + 300); await page.mouse.wheel(0, -120); await expect.poll(() => zoomOf(page)).toBeGreaterThan(far); await expect(body).not.toHaveAttribute('data-whole');
  await page.getByRole('button', { name: /^Follow / }).click(); await expect.poll(() => zoomOf(page)).toBe(first); await expect(page.getByRole('button', { name: /^Follow / })).toBeHidden();
  // The picture can be dragged close up as well.
  await page.mouse.move(box.x + 300, box.y + 300); await page.mouse.down(); await page.mouse.move(box.x + 200, box.y + 200, { steps: 5 }); await page.mouse.up(); await expect(page.getByRole('button', { name: /^Follow / })).toBeVisible(); expect(errors).toEqual([]);
});
test('a small notch is enough, one way and straight back, and the size is shown with its limits', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone has no wheel.');
  const { errors } = await open(page), box = (await page.locator('#stage').boundingBox())!, first = await zoomOf(page), shown = page.locator('#size'); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await expect(shown).toHaveText(`${first * 100}%`);
  await page.mouse.wheel(0, 40); await expect.poll(() => zoomOf(page)).toBeLessThan(first); await page.mouse.wheel(0, -40); await expect.poll(() => zoomOf(page)).toBe(first);
  // A browser tells of two quick notches in one go: they are two steps.
  const names: number[] = []; for (const by of [120, -120]) { await page.mouse.wheel(0, by); await expect.poll(() => zoomOf(page)).not.toBe(names.at(-1) ?? first); names.push(await zoomOf(page)); await page.waitForTimeout(300); }
  await page.mouse.wheel(0, -120); await page.waitForTimeout(300); const top = await zoomOf(page); await page.mouse.wheel(0, 240); await expect.poll(() => zoomOf(page)).toBe(names[0]); expect(top).toBeGreaterThan(first); while (await zoomOf(page) < first) { await page.mouse.wheel(0, -120); await page.waitForTimeout(300); }
  const nearer = page.getByRole('button', { name: 'Zoom in' }), farther = page.getByRole('button', { name: 'Zoom out' });
  for (let i = 0; i < 6 && await nearer.isEnabled(); i++) await nearer.click(); await expect(nearer).toBeDisabled(); await expect(shown).toHaveText('400%');
  for (let i = 0; i < 8 && await farther.isEnabled(); i++) await farther.click(); await expect(farther).toBeDisabled(); await expect(page.locator('body')).toHaveAttribute('data-whole', ''); await expect(nearer).toBeEnabled(); expect(errors).toEqual([]);
});
test('on a very wide screen one step out and one back is where one began', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone is not that wide.');
  await page.setViewportSize({ width: 3440, height: 1440 }); const { errors } = await open(page), first = await zoomOf(page); expect(first).toBeGreaterThan(4);
  await page.getByRole('button', { name: 'Zoom out' }).click(); await expect.poll(() => zoomOf(page)).toBe(4); await page.getByRole('button', { name: 'Zoom in' }).click(); await expect.poll(() => zoomOf(page)).toBe(first); await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled(); expect(errors).toEqual([]);
});
test('there is a sign over two who talk beside each other, and none once they part', async ({ page }) => {
  const { say, errors } = await open(page), body = page.locator('body'), a = (await body.getAttribute('data-following'))!, b = a === 'c1' ? 'c2' : 'c1', tick = Number(await body.getAttribute('data-tick'));
  const put = (id: string, x: number, y: number) => ({ id, name: id === a ? 'Ana' : 'Ben', look: { skin: '#c98f68', hair: '#503428', outfit: '#397889' }, pos: { x, y }, facing: 'down', status: 'awake', driver: 'routine', job: 'baker', thought: '', doing: 'resting' });
  const meet = async (x: number, events: object[]) => { for (let i = 0; i < 8; i++) { say({ t: 'frame', tick: tick + 1, characters: [put(a, 20, 30), put(b, x, 30)], creatures: [] }); if (i === 1) say({ t: 'events', events }); await page.waitForTimeout(100); if (await body.getAttribute('data-over') !== '' && await body.getAttribute('data-over') !== null) break; } };
  const talk = { tick, type: 'talked', actorId: a, targetId: b, data: { text: 'Hello' } }; await expect(async () => { await meet(21, [talk]); expect(await body.getAttribute('data-over')).toEqual(expect.stringContaining(`talk:${a}`)); expect(await body.getAttribute('data-over')).toContain(`talk:${b}`); }).toPass({ timeout: 15_000 });
  await expect(async () => { say({ t: 'frame', tick: tick + 2, characters: [put(a, 20, 30), put(b, 22, 32)], creatures: [] }); await page.waitForTimeout(100); expect(await body.getAttribute('data-over') ?? '').not.toMatch(new RegExp(`talk:(${a}|${b})( |$)`)); }).toPass({ timeout: 8000 });
  expect(errors).toEqual([]);
});
