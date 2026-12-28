import { expect, test, type WebSocketRoute } from '@playwright/test';

test('someone who comes to town can be watched, and is gone from the page when they leave', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); let line!: WebSocketRoute; await page.routeWebSocket(/\/ws$/, ws => { line = ws; const up = ws.connectToServer(); up.onMessage(m => ws.send(m)); });
  await page.goto('/'); const body = page.locator('body'); await expect(body).toHaveAttribute('data-following', /^[cv]\d+$/); const tell = async (m: object) => line.send(JSON.stringify(m)), tick = Number(await body.getAttribute('data-tick'));
  await tell({ t: 'frame', tick, creatures: [], characters: [{ id: 'j7', name: 'Zelda-Lou', look: { hair: '#112233', shirt: '#445566' }, pos: { x: 45, y: 43 }, facing: 'down', status: 'awake', driver: 'routine', job: 'farmer', thought: '', doing: 'resting' }] });
  await page.locator('#view').click();
  const people = page.locator('#people'), her = people.getByRole('button', { name: 'Zelda-Lou' });
  // Travellers may enter or leave independently of the eleven residents and our newcomer.
  const residents = people.getByRole('button').filter({ hasNotText: / · visiting$/ });
  if (!await her.isVisible()) await page.getByRole('tab', { name: /people|town/i }).first().click().catch(() => {});
  await her.click(); await expect(body).toHaveAttribute('data-following', 'j7'); await expect(residents).toHaveCount(12);
  await tell({ t: 'events', events: [{ tick, type: 'left', actorId: 'j7', data: { name: 'Zelda-Lou' } }] }); await tell({ t: 'gone', id: 'j7' });
  await expect(body).not.toHaveAttribute('data-following', 'j7'); await expect(body).toHaveAttribute('data-following', /^([cv]\d+)?$/); await expect(her).toHaveCount(0); await expect(residents).toHaveCount(11);
  await expect(page.locator('#news')).toContainText('Zelda-Lou has left town'); await expect(page.locator('#doing')).not.toContainText('Zelda'); expect(errors).toEqual([]);
});
