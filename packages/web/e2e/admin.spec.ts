import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('a line is reported in two taps, and the owner hides it from a phone', async ({ page, browser }, info) => {
  const port = 8830 + info.parallelIndex, dir = mkdtempSync(join(tmpdir(), 'metaville-')), at = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['--import', 'tsx', 'packages/web/e2e/town-with-words.ts'], { env: { ...process.env, METAVILLE_PORT: String(port), METAVILLE_DB: join(dir, 'world.db'), METAVILLE_BILLING_DB: join(dir, 'billing.db'), METAVILLE_KEY_FILES: 'off', DEEPSEEK_API_KEY: '', METAVILLE_ADMIN_PASSWORD: 'open sesame' } });
  try {
    await expect(async () => { await page.goto(at); }).toPass(); await expect(page.locator('body')).toHaveAttribute('data-status', 'live'); writeFileSync(join(dir, 'world.db.say'), ''); await expect(page.locator('#news')).toContainText('You smell of old fish');
    const report = page.locator('#report'), line = page.locator('#line'); await expect(line).toContainText('You smell of old fish', { timeout: 20_000 }); await report.click(); await expect(report).toHaveText(/^Report .+\?$/); await report.click(); await expect(report).toHaveText('Reported. Thank you.');
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage(); await phone.goto(`${at}/admin.html`); await phone.getByLabel('Password').fill('open sesame'); await phone.getByRole('button', { name: 'Log in' }).tap(); const reports = phone.getByRole('region', { name: 'Reports' }); await expect(reports).toContainText('You smell of old fish'); await expect(reports).toContainText('reported by 1 person'); await reports.getByRole('button', { name: 'Hide' }).tap(); await expect(reports).not.toContainText('smell');
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await expect(page.locator('#news')).not.toContainText('smell'); await expect(line).not.toContainText('smell'); await page.reload(); await expect(page.locator('#news li').first()).toBeAttached(); await expect(page.locator('#news')).not.toContainText('smell');
  } finally { server.kill('SIGKILL'); }
});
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
    const coming = page.getByRole('region', { name: 'Coming laws' }); await expect(coming).toContainText('A higher market fee'); await expect(coming).toContainText("The town's share of each sale, in percent: 5 → 9"); await expect(coming.getByText('tax.sale_percent')).toBeHidden(); await coming.getByText('Exactly').click(); await expect(coming.getByText('tax.sale_percent')).toBeVisible(); await page.waitForTimeout(3500); await expect(coming.getByText('tax.sale_percent')).toBeVisible(); page.once('dialog', d => d.accept()); await coming.getByRole('button', { name: 'Withdraw' }).click(); await expect(coming).not.toContainText('A higher market fee'); await expect(page.getByRole('region', { name: 'Past laws' })).toContainText('withdrawn');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.reload(); await expect(page.getByRole('region', { name: 'Health' })).toContainText('Running');
  } finally { server.kill('SIGKILL'); }
});
