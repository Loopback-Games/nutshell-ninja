import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, type Plugin } from 'vitest/config';

/** Serves tests/replays/<name>.json at <base>replays/ in dev only: replays never ship. */
function devReplays(): Plugin {
  return {
    name: 'dev-replays',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /\/replays\/([\w-]+)\.json(?:\?|$)/.exec(req.url ?? '');
        const file = m?.[1] ? resolve('tests/replays', `${m[1]}.json`) : null;
        if (!file || !existsSync(file)) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(readFileSync(file));
      });
    },
  };
}

// Project pages are served from https://<org>.github.io/<repo>/; the justfile owns the default
// and CI sets it deliberately, so a build is the same wherever it runs.
const base = process.env.BASE_PATH || '/';

// The title screen shows the version; package.json is the one place it is set.
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [devReplays()],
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
