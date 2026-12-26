import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';

type Town = { at: string; link(email: string): string };
const test = base.extend<{ town: Town }>({
  town: async ({}, use, info) => {
    const port = 8850 + info.parallelIndex, dir = mkdtempSync(join(tmpdir(), 'metaville-join-')), mails = join(dir, 'mails'), at = `http://127.0.0.1:${port}`;
    const server = spawn(process.execPath, ['--import', 'tsx', 'packages/web/e2e/town-to-join.ts'], { stdio: 'ignore', env: { ...process.env, METAVILLE_PORT: String(port), METAVILLE_DB: join(dir, 'world.db'), METAVILLE_BILLING_DB: join(dir, 'billing.db'), MAILS: mails } });
    await expect(async () => { expect((await fetch(at)).status).toBe(200); }).toPass({ timeout: 20_000 });
    await use({ at, link: email => /http\S+/.exec(readFileSync(mails, 'utf8').trim().split('\n').map(l => JSON.parse(l) as { to: string; text: string }).findLast(m => m.to === email)!.text)![0] });
    server.kill('SIGKILL'); await new Promise(r => server.once('exit', r)); expect(existsSync(mails)).toBe(true);
  },
});
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
async function signIn(page: Page, t: Town, email = 'ann@example.com') {
  await page.goto(`${t.at}/signin.html`); await page.getByLabel('Your email address').fill(email); await page.getByRole('button', { name: 'Send me a link' }).click(); await expect(page.getByRole('status')).toContainText('Look in your mail'); await page.goto('about:blank'); await page.goto(t.link(email)); await page.getByRole('button', { name: 'Sign in' }).click();
}
async function describe(page: Page, name: string) {
  await page.getByLabel('Name', { exact: true }).fill(name); await page.getByRole('radio', { name: 'Blond' }).check(); await page.getByLabel('Job').selectOption('baker'); await page.getByLabel('What are they like?').fill('Cheerful, stubborn and always early'); await page.getByLabel('First goal').fill('Own a bakery');
}

test('a stranger goes from the front page to watching their own character', async ({ page, town }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); }); await page.goto(town.at); await page.getByRole('link', { name: 'Join in' }).click(); await expect(page.getByText('your own DeepSeek key')).toBeVisible(); await fits(page); await page.getByRole('link', { name: 'Start with your email address' }).click(); await signIn(page, town); await expect(page).toHaveURL(/join\.html$/);
  const before = await page.locator('#portrait').evaluate((c: HTMLCanvasElement) => c.toDataURL()); await describe(page, 'Mary-Lou Baker'); expect(await page.locator('#portrait').evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(before); await fits(page); await page.screenshot({ path: info.outputPath('character.png'), fullPage: true }); await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Step 2 of 3')).toBeVisible(); await expect(page.locator('#key')).toContainText('ann@example.com'); await expect(page.getByLabel('DeepSeek key')).toHaveAttribute('type', 'password'); await page.getByLabel('DeepSeek key').fill('sk-good-key-0001'); await page.getByLabel(/may try this key/).check(); await fits(page); await page.screenshot({ path: info.outputPath('key.png'), fullPage: true }); await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Step 3 of 3')).toBeVisible(); await expect(page.locator('#gift')).toContainText('50 coins'); await expect(page.locator('#summary')).toContainText('Mary-Lou Baker, baker'); await fits(page); await page.screenshot({ path: info.outputPath('check.png'), fullPage: true }); await page.getByRole('button', { name: 'Send them' }).click(); await expect(page.locator('#agreed-wrong')).toContainText('confirm'); await page.getByLabel(/I have read this/).check(); await page.getByRole('button', { name: 'Send them' }).dblclick();
  await expect(page).toHaveURL(/watch=j1$/, { timeout: 15_000 }); await expect(page.locator('body')).toHaveAttribute('data-following', 'j1'); await expect(page.locator('#card')).toContainText('Mary-Lou Baker, baker'); await page.screenshot({ path: info.outputPath('town.png') });
  await page.getByRole('link', { name: 'Yours' }).click(); await expect(page.getByRole('heading', { name: 'Mary-Lou Baker' })).toBeVisible(); await expect(page.locator('#spending')).toContainText('less than a cent of $1.00 spent today'); await expect(page.locator('#has-key')).toContainText(/Key added on \d+ \w+/); await fits(page); await page.screenshot({ path: info.outputPath('me.png'), fullPage: true }); expect(await page.content()).not.toContain('sk-good');
  await page.getByRole('button', { name: 'Pause' }).click(); await expect(page.locator('#how')).toContainText('Paused'); await page.getByLabel('What only you know').fill('Never sell bread'); await page.locator('#wishes').getByRole('button').click(); await expect(page.getByRole('status')).toContainText('Saved'); await page.reload(); await expect(page.getByLabel('What only you know')).toHaveValue('Never sell bread');
  await page.getByLabel('Type their name').fill('Mary-Lou Baker'); await page.getByRole('button', { name: 'Leave town' }).click(); await expect(page.getByText('You have nobody in town')).toBeVisible(); await page.getByLabel('Type delete').fill('delete'); await page.getByRole('button', { name: 'Delete my account' }).click(); await expect(page).toHaveURL(`${town.at}/`); await expect(page.getByRole('link', { name: 'Join in' })).toBeVisible(); expect(errors).toEqual([]);
});
test('mistakes in the form are explained beside the field, and nothing typed is lost', async ({ page, town }) => {
  await signIn(page, town); await expect(page).toHaveURL(/join\.html$/); await page.getByLabel('Name', { exact: true }).fill('X'); await page.getByLabel('What are they like?').fill('Mail me at a@b.example, I am waiting'); await page.getByLabel('First goal').fill('Own a boat'); await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#name-wrong')).toContainText('2 to 20 letters'); await expect(page.locator('#personality-wrong')).toContainText('email address'); await expect(page.locator('#goals-wrong')).toBeHidden(); await expect(page.getByLabel('Name', { exact: true })).toBeFocused(); await expect(page.getByLabel('What are they like?')).toHaveValue(/waiting$/);
  await page.reload(); await expect(page.getByLabel('Name', { exact: true })).toHaveValue('X'); await expect(page.getByLabel('First goal')).toHaveValue('Own a boat'); await describe(page, 'Zed Lee'); await page.getByRole('button', { name: 'Next' }).click(); await expect(page.getByText('Step 2 of 3')).toBeVisible(); await page.getByRole('button', { name: 'Next' }).click(); await expect(page.locator('#key-wrong')).toContainText('add your DeepSeek key');
  await page.getByLabel('DeepSeek key').fill('sk-bad-key-0001'); await page.getByLabel(/may try this key/).check(); await page.getByLabel('Most dollars a day').fill('0.01'); await page.getByRole('button', { name: 'Next' }).click(); await expect(page.locator('#dollars-wrong')).toContainText('between'); await expect(page.getByLabel('DeepSeek key')).toHaveValue('sk-bad-key-0001'); await page.getByLabel('Most dollars a day').fill('2'); await page.getByRole('button', { name: 'Next' }).click(); await expect(page.locator('#key-wrong')).toContainText('did not accept'); await expect(page.getByLabel('DeepSeek key')).toHaveValue('');
  await page.getByRole('button', { name: 'Back' }).click(); await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Zed Lee'); expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('sk-bad');
  // Signed out elsewhere in the meantime.
  await page.context().clearCookies(); await page.getByRole('button', { name: 'Next' }).click(); await expect(page.getByRole('status')).toContainText('not signed in any more'); await signIn(page, town, 'bob@example.com'); await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Zed Lee');
});
