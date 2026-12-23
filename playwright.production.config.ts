import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e/production',
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 120000,
  },
});
