import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e/smoke',
  use: { baseURL: 'http://127.0.0.1:4173', locale: 'th-TH', trace: 'off' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  workers: 2,
  retries: 0,
  webServer: {
    command: 'node scripts/serve.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
})
