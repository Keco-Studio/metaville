import { expect, test, type Page } from '@playwright/test';
import type { ServerMessage } from '@metaville/shared';

const TEXT = `<i>Four</i> a sack? ${'Never in my life. '.repeat(20)}`.slice(0, 200);
async function open(page: Page) {
  let say: (m: ServerMessage) => void = () => {}; await page.routeWebSocket(/\/ws$/, ws => { ws.connectToServer(); say = m => ws.send(JSON.stringify(m)); });
  await page.goto('/'); await expect(page.locator('body')).toHaveAttribute('data-following', /^[cv]\d+$/); const ids = await page.locator('#people button').evaluateAll(all => all.map(b => [b.dataset.id!, b.textContent!] as const));
  const [me, name] = ids[0]!, far = ids[1]![0]; await page.evaluate(id => (document.querySelector(`#people button[data-id="${id}"]`) as HTMLElement).click(), me);
  const speak = async (text: string, who = me, to = far) => { const tick = Number(await page.locator('body').getAttribute('data-tick')); say({ t: 'events', events: [{ tick, type: 'talked', actorId: who, targetId: to, data: { text } }] }); };
  return { speak, name, shout: (text: string) => speak(text, far, me), line: page.locator('#line') };
}
test('a long line fits, leaves the person in view, and its markup is plain text', async ({ page }) => {
  const { speak, name, line } = await open(page); await speak(TEXT); await expect(line).toContainText('<i>Four</i> a sack?'); await expect(line.locator('i')).toHaveCount(0); await expect(page.locator('#plate')).toHaveText(name);
  const at = await page.evaluate(() => { const c = document.getElementById('caption')!, r = c.getBoundingClientRect(), s = document.getElementById('stage')!.getBoundingClientRect(); return { fits: c.scrollWidth <= c.clientWidth && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, gap: r.top - (s.top + s.height / 2) }; });
  expect(at.fits).toBe(true); expect(at.gap).toBeGreaterThan(60); await expect(page.locator("#heard")).toHaveText(`${name} says: ${TEXT.trim()}`);
});
test('a tap or Space finishes the line, then moves on', async ({ page }) => {
  const { speak, line } = await open(page); await speak(TEXT); await expect(line).toBeVisible(); const rest = page.locator('#line .rest');
  await page.locator('#caption').click(); await expect(rest).toHaveText(''); await expect(line).toBeVisible(); await page.locator('#caption').click(); await expect(line).toBeHidden();
  await speak(TEXT); await expect(line).toBeVisible(); await page.evaluate(() => (document.activeElement as HTMLElement).blur()); await page.keyboard.press('Space'); await expect(rest).toHaveText(''); await page.keyboard.press('Space'); await expect(line).toBeHidden();
});
test('with reduced motion the whole line is there at once', async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); const { speak, line } = await open(page); await speak(TEXT); await expect(line).toBeVisible(); expect(await page.locator('#line .rest').textContent()).toBe(''); });
test('words of someone at the other end of town are not shown', async ({ page }) => {
  const { speak, shout, line } = await open(page); await shout('Can you hear me?'); await speak(TEXT); await expect(line).toContainText('a sack?'); await expect(page.locator('#heard')).not.toContainText('hear me');
});
