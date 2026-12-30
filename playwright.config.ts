import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = 8795;
export const MINDS_PORT = 8796;
export const LAWS_PORT = 8794;
export const WORK_PORT = 8793;
const town = (port: number, command: string) => {
  const folder = join(tmpdir(), `metaville-e2e-${port}-${Date.now()}`);
  return {
    command, url: `http://127.0.0.1:${port}`, reuseExistingServer: false, timeout: 60_000,
    env: { METAVILLE_SEED: '1', METAVILLE_PORT: String(port), METAVILLE_DB: join(folder, 'world.db'), METAVILLE_BILLING_DB: join(folder, 'billing.db'), METAVILLE_KEY_FILES: 'off', METAVILLE_LAND: 'settled', DEEPSEEK_API_KEY: '' },
  };
};
const DESKTOP = { viewport: { width: 1280, height: 800 } }, PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true }, ALONE = /@alone/;
export default defineConfig({
  testDir: 'packages/web/e2e',
  timeout: 45_000,
  // While every page loads at once, five seconds are sometimes too few.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Every page draws a whole town without a graphics card. More at once than this only slow each other down.
  workers: 8,
  use: { baseURL: `http://127.0.0.1:${PORT}`, browserName: 'chromium' },
  projects: [
    { name: 'desktop', use: DESKTOP, grepInvert: ALONE },
    { name: 'phone', use: PHONE, grepInvert: ALONE },
    // What measures smoothness runs by itself, one after the other, once all the rest is done.
    { name: 'desktop alone', use: DESKTOP, grep: ALONE, dependencies: ['desktop', 'phone'] },
    { name: 'phone alone', use: PHONE, grep: ALONE, dependencies: ['desktop alone'] },
  ],
  // Neither reads a key from this computer, and neither can reach DeepSeek.
  webServer: [town(PORT, 'npm run build -w @metaville/web && node --import tsx packages/server/src/run.ts'), town(MINDS_PORT, 'node --import tsx packages/web/e2e/town-with-minds.ts'), town(LAWS_PORT, 'node --import tsx packages/web/e2e/town-with-laws.ts'), town(WORK_PORT, 'node --import tsx packages/web/e2e/town-at-work.ts')],
});
