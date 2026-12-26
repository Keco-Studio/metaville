import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('the owner can log in, read the costs, pause and withdraw on a phone', async ({ page }, info) => {
  const port = 8810 + info.parallelIndex, dir = mkdtempSync(join(tmpdir(), 'metaville-'));
  const server = spawn(process.execPath, ['--import', 'tsx', 'packages/web/e2e/town-with-laws.ts'], { env: { ...process.env, METAVILLE_PORT: String(port), METAVILLE_DB: join(dir, 'world.db'), METAVILLE_BILLING_DB: join(dir, 'billing.db'), METAVILLE_KEY_FILES: 'off', DEEPSEEK_API_KEY: '', METAVILLE_ADMIN_PASSWORD: 'open sesame' }, stdio: 'ignore' });
  try {
    await expect(async () => { await page.goto(`http://127.0.0.1:${port}/admin.html`); }).toPass();
    await page.getByLabel('Password').fill('wrong'); await page.getByRole('button', { name: 'Log in' }).click(); await expect(page.getByRole('alert')).toContainText('not the password');
    await page.getByLabel('Password').fill('open sesame'); await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('region', { name: 'Health' })).toContainText('Running'); await expect(page.getByRole('region', { name: 'Spending' })).toContainText('Minds are off');
    await page.getByRole('button', { name: 'Pause' }).click(); await expect(page.getByRole('region', { name: 'Health' })).toContainText('Paused');
    const town = await page.context().newPage(); await town.goto(`http://127.0.0.1:${port}/`); await expect(town.getByRole('status')).toHaveText('Paused'); await town.waitForTimeout(6000); await expect(town.locator('body')).toHaveAttribute('data-status', 'live');
    await page.getByRole('button', { name: 'Resume' }).click(); await expect(town.getByRole('status')).toBeHidden();
    const coming = page.getByRole('region', { name: 'Coming laws' }); await expect(coming).toContainText('A higher market fee'); page.once('dialog', d => d.accept()); await coming.getByRole('button', { name: 'Withdraw' }).click(); await expect(coming).not.toContainText('A higher market fee'); await expect(page.getByRole('region', { name: 'Past laws' })).toContainText('withdrawn');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.reload(); await expect(page.getByRole('region', { name: 'Health' })).toContainText('Running');
  } finally { server.kill('SIGKILL'); }
});
