import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { lanternLane } from '../../src/levels/lantern-lane';
import { whisperingOaks } from '../../src/levels/whispering-oaks';

/** Collects console errors and page errors, so a test can assert a clean run. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function ready(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForSelector('body[data-ready="true"]', { timeout: 90_000 });
}

const recordedHash = (name: string): unknown =>
  (JSON.parse(readFileSync(`tests/replays/${name}.json`, 'utf8')) as { hash?: unknown }).hash;

async function runReplay(page: Page, name: string): Promise<void> {
  await ready(page, `/?replay=${name}&fast&quality=low`);
  await page.waitForFunction(() => window.__nn?.replayDone === true, null, { timeout: 90_000 });
}

test('boots clean', async ({ page }) => {
  const errors = watchErrors(page);
  await ready(page, '/?quality=low');
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nutshell Ninja' })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
});

test('tutorial replay reaches checkpoint 1', async ({ page }) => {
  const errors = watchErrors(page);
  await runReplay(page, 'tutorial');
  const state = await page.evaluate(() => {
    const nn = window.__nn;
    return nn ? { x: nn.player.x, hash: nn.hash, checkpoint: nn.sim.checkpoint.id } : null;
  });
  const first = whisperingOaks.checkpoints[0];
  expect(state?.checkpoint).toBe(first?.id);
  expect(state?.x).toBeGreaterThan(first?.x ?? Infinity);
  expect(state?.hash).toBe(recordedHash('tutorial'));
  expect(errors).toEqual([]);
});

test('boss replay reaches results and continues into Lantern Lane', async ({ page }) => {
  const errors = watchErrors(page);
  await runReplay(page, 'boss-story');
  await expect(page.locator('[data-screen="results"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: /cleared/ })).toBeVisible();
  expect(await page.evaluate(() => window.__nn?.hash)).toBe(recordedHash('boss-story'));
  await page.getByRole('button', { name: 'Next Level' }).click();
  await page.waitForFunction(() => window.__nn?.scene === 'shops' && window.__nn.tick > 0);
  expect(await page.evaluate(() => window.__nn?.sim.difficulty)).toBe('story');
  await page.evaluate(() => {
    const sim = window.__nn?.sim;
    if (sim) sim.player.body.x = 284;
  });
  // Entering the courtyard can take several frames on software rendering.
  await page.waitForFunction(() => window.__nn?.sim.boss?.kind === 'skunk', null, {
    timeout: 30_000,
  });
  await expect(page.getByText('Sable the Skunk')).toBeVisible();
  await page.evaluate(() => {
    const boss = window.__nn?.sim.boss;
    if (boss) boss.health = 0;
  });
  await expect(page.getByRole('heading', { name: 'Lantern Lane cleared!' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('button', { name: 'Next Level' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Replay Level' }).click();
  await page.waitForFunction(() => window.__nn?.scene === 'shops' && window.__nn.tick > 0);
  expect(errors).toEqual([]);
});

test('gamepad stub moves player', async ({ page }) => {
  // Playwright has no gamepad emulation: stand in for one pad holding D-pad right.
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, (_, i) => ({
      pressed: i === 15,
      touched: i === 15,
      value: i === 15 ? 1 : 0,
    }));
    const pad = {
      id: 'stub',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons,
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null] });
  });
  await ready(page, '/?start&quality=low');
  const x0 = await page.evaluate(() => window.__nn?.player.x ?? 0);
  await page.waitForTimeout(1000);
  const x1 = await page.evaluate(() => window.__nn?.player.x ?? 0);
  expect(x1).toBeGreaterThan(x0 + 1);
});

test.describe('section screenshots', () => {
  // Two simultaneous SwiftShader captures can exhaust the CI runner's CPU budget.
  test.describe.configure({ mode: 'default' });
  for (const level of [whisperingOaks, lanternLane]) {
    test(level.name, async ({ page }) => {
      const errors = watchErrors(page);
      await ready(page, `/?start&level=${level.id}&quality=low`);
      // Frame the canal past the checkpoint and the courtyard inside the gates.
      const offset = level === lanternLane ? 12 : 4;
      for (const section of level.sections) {
        const spot = level.route
          .map((e) => e.to)
          .find((p) => p.x >= section.fromX + offset && p.x < section.toX);
        if (!spot) throw new Error(`Missing screenshot position for ${section.id}`);
        await page.evaluate(({ x, y }) => {
          const sim = window.__nn?.sim;
          if (!sim) return;
          sim.player.body.x = x;
          sim.player.body.y = y;
          sim.player.body.vx = 0;
          sim.player.body.vy = 0;
          sim.player.health = sim.player.maxHealth;
        }, spot);
        await page.waitForTimeout(1200);
        expect(await page.evaluate(() => window.__nn?.scene)).toBe(section.id);
        await page.screenshot({ path: `screenshots/e2e-${section.id}.png` });
      }
      expect(errors).toEqual([]);
    });
  }
});
