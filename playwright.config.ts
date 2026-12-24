import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:4197';
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 30000,
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' },
    },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  use: { baseURL, viewport: { width: 1024, height: 768 }, hasTouch: true },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4197 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
});
