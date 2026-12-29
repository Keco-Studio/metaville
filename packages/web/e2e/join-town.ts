import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';

/** One that nobody has. With fixed numbers, two runs at once visited each other's towns. */
const freePort = (): Promise<number> => new Promise((done, no) => { const s = createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => done(port)); }); });
export type Town = { at: string; link(email: string): string };
export const test = base.extend<{ town: Town; /** Neighbours, a bush and a market with offers wait for whoever arrives. */ busy: boolean; /** A law there lets nobody buy fewer than two at once. */ pairs: boolean }>({
  busy: [false, { option: true }],
  pairs: [false, { option: true }],
  town: async ({ busy, pairs }, use) => {
    const port = await freePort(), dir = mkdtempSync(join(tmpdir(), 'metaville-join-')), mails = join(dir, 'mails'), at = `http://127.0.0.1:${port}`;
    const server = spawn(process.execPath, ['--import', 'tsx', 'packages/web/e2e/town-to-join.ts'], { stdio: 'ignore', env: { ...process.env, METAVILLE_PORT: String(port), METAVILLE_DB: join(dir, 'world.db'), METAVILLE_BILLING_DB: join(dir, 'billing.db'), MAILS: mails, BUSY: busy ? '1' : '' , PAIRS: pairs ? '1' : ''} });
    await expect(async () => { expect((await fetch(at)).status).toBe(200); }).toPass({ timeout: 20_000 });
    await use({ at, link: email => /http\S+/.exec(readFileSync(mails, 'utf8').trim().split('\n').map(l => JSON.parse(l) as { to: string; text: string }).findLast(m => m.to === email)!.text)![0] });
    server.kill('SIGKILL'); await new Promise(r => server.once('exit', r)); expect(existsSync(mails)).toBe(true);
  },
});

/** Signs up, sends Robin Dale in and waits until they are in town. */
export async function sendRobin(page: Page, town: Town): Promise<void> {
  const email = 'driver@example.com';
  await page.goto(town.at + '/signin.html');
  await page.getByLabel('Your email address').fill(email);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByRole('status')).toContainText('Look in your mail');
  await page.goto(town.link(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Robin Dale');
  await page.getByRole('radio', { name: 'Blond' }).check();
  await page.getByLabel('Job').selectOption('baker');
  await page.getByLabel('What are they like?').fill('Curious and always early');
  await page.getByLabel('First goal').fill('Learn to bake');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('DeepSeek key').fill('sk-fake-key-for-controls');
  await page.getByLabel(/may try this key/).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/I have read this/).check();
  await page.getByRole('button', { name: 'Send them' }).click();
  await expect(page).toHaveURL(/watch=j1/);
}
