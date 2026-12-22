import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4173';
const prefix = '/verification/walking-shade/';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.pw.ts',
  use: { baseURL: origin + prefix, browserName: 'chromium', timezoneId: 'Asia/Tokyo' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --base ' + prefix,
    url: origin + prefix,
  },
});
