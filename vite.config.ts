import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Project pages are served from https://<org>.github.io/<repo>/; the justfile owns the default
// and CI sets it deliberately, so a build is the same wherever it runs.
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html', 'lcov'],
      include: ['src/**/*.ts'],
      // Thresholds are ratcheted in once the suite exists: measure, shave, never lower.
    },
    projects: [
      {
        // Everything that needs no browser: the whole simulation and the pure view helpers.
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          exclude: ['**/node_modules/**', 'tests/**/*.browser.test.ts', 'tests/e2e/**'],
          testTimeout: 60_000,
        },
      },
      {
        // Modules that need a real browser: WebGL, DOM input, the GLB loader, Web Audio.
        extends: true,
        test: {
          name: 'browser',
          include: ['tests/**/*.browser.test.ts'],
          testTimeout: 30_000,
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            instances: [{ browser: 'chromium' }],
            provider: playwright({
              launchOptions: {
                args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader'],
              },
            }),
          },
        },
      },
    ],
  },
});
