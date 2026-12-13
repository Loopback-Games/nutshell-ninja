import { defineConfig } from '@playwright/test';

const port = 5299;

// End-to-end: the real page in Chromium (no WebKit on this platform), against the dev server so
// the replay files under tests/replays are served.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}/`,
    viewport: { width: 1280, height: 720 },
    trace: 'off',
    launchOptions: {
      args: ['--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'],
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    // --bypass-lock: a developer's own `just run` may already hold the project's Vite lock.
    command: `npx vite --port ${port} --strictPort --bypass-lock`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
