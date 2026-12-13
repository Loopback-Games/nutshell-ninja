// Dev-only: frame stats with Hazel standing among enemies. Usage:
//   node tools/gallery/perf-enemies.mjs <base-url> <angle: gl-egl|vulkan> <preset> <x> [<x>...]
import { chromium } from 'playwright';

const [, , base, angle, preset, ...xs] = process.argv;
const browser = await chromium.launch({
  args: [
    `--use-angle=${angle}`,
    '--ignore-gpu-blocklist',
    ...(angle === 'vulkan' ? ['--enable-features=Vulkan'] : []),
  ],
});
for (const x of xs) {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  await page.goto(`${base}?start&perf&quality=${preset}`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, {
    timeout: 60000,
  });
  await page.evaluate((px) => {
    const p = window.__nn.sim.player.body;
    p.x = px;
    p.y = 3;
  }, Number(x));
  // A full overlay window (600 frames) after the move.
  await page.waitForTimeout(11000);
  const text = await page.locator('[data-testid="perf"]').textContent();
  const shot = `screenshots/perf-enemies-${x}.png`;
  await page.screenshot({ path: shot });
  console.log(`x=${x}`, text.replace(/\n/g, ' | '));
  await page.close();
}
await browser.close();
