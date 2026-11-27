import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:3000' },
  webServer: {
    command: 'python3 -m http.server 3000 -d public',
    url: 'http://localhost:3000/tracker.html',
    reuseExistingServer: true,
  },
});
