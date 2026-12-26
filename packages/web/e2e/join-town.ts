import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';

export type Town = { at: string; link(email: string): string };
export const test = base.extend<{ town: Town }>({
  town: async ({}, use, info) => {
    const port = 8850 + info.parallelIndex, dir = mkdtempSync(join(tmpdir(), 'metaville-join-')), mails = join(dir, 'mails'), at = `http://127.0.0.1:${port}`;
    const server = spawn(process.execPath, ['--import', 'tsx', 'packages/web/e2e/town-to-join.ts'], { stdio: 'ignore', env: { ...process.env, METAVILLE_PORT: String(port), METAVILLE_DB: join(dir, 'world.db'), METAVILLE_BILLING_DB: join(dir, 'billing.db'), MAILS: mails } });
    await expect(async () => { expect((await fetch(at)).status).toBe(200); }).toPass({ timeout: 20_000 });
    await use({ at, link: email => /http\S+/.exec(readFileSync(mails, 'utf8').trim().split('\n').map(l => JSON.parse(l) as { to: string; text: string }).findLast(m => m.to === email)!.text)![0] });
    server.kill('SIGKILL'); await new Promise(r => server.once('exit', r)); expect(existsSync(mails)).toBe(true);
  },
});
