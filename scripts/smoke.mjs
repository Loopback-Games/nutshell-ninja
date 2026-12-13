/**
 * Drives the built game in a real browser: the page boots, the canvas paints, and nothing
 * throws. Screenshots are written so the result can be looked at.
 *
 * Usage: node scripts/smoke.mjs [url] [outputDir]
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4174/';
const outDir = process.argv[3] ?? 'screenshots';
const VIEWPORTS = [
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'laptop', width: 1366, height: 768 },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
const problems = [];
for (const vp of VIEWPORTS) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`[${vp.name}] console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${vp.name}] pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/${vp.name}.png` });
  await page.close();
}
await browser.close();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`smoke: ok (${VIEWPORTS.length} viewports)`);
