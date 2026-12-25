import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = 8795;
export default defineConfig({
  testDir: 'packages/web/e2e',
  timeout: 45_000,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${PORT}`, browserName: 'chromium' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  webServer: {
    command: 'npm run build -w @metaville/web && node --import tsx packages/server/src/run.ts',
    url: `http://127.0.0.1:${PORT}`,
    env: { METAVILLE_PORT: String(PORT), METAVILLE_DB: join(tmpdir(), `metaville-e2e-${Date.now()}`, 'world.db') },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
